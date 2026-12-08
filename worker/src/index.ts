import { chapters, type AnswerValue, type Answers, type Person } from '../../src/briefing/questions';
import { pendingQuestions } from '../../src/briefing/answers';
import { parseHidden } from '../../src/briefing/visibility';
import { briefingPdf } from './pdf';
import { briefingEmail, briefingFilename } from './email';
import { handleAdmin } from './admin';
import { handleShare } from './projects';
import { handleAssinafyWebhook } from './assinafy';
import { sendMail } from './resend';

// Generous for 70 questions with long texts; anything bigger is not a real briefing
const MAX_BODY_BYTES = 200_000;
const MAX_TEXT = 5_000;
const MAX_PEOPLE = 20;

/** Every answer key the form can send: question ids and their "other" fields */
const KNOWN_KEYS = new Set(
  chapters.flatMap((chapter) => chapter.questions).flatMap((q) => (q.extra ? [q.id, `${q.id}_extra`] : [q.id])),
);

export default {
  async fetch(request, env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === '/api/briefing' || url.pathname === '/api/briefing/invite') {
      return handleBriefing(request, env, url);
    }
    if (url.pathname.startsWith('/api/admin/')) {
      return handleAdmin(request, env, url.pathname.slice('/api/admin'.length));
    }
    // Secret links to a file sent to a client (the proposal); public, outside Access
    const adminHost = url.hostname === env.ADMIN_HOST || !!env.DEV_ADMIN_EMAIL;
    if (adminHost && url.pathname.startsWith('/p/') && request.method === 'GET') {
      return handleShare(env, url.pathname.slice('/p/'.length));
    }
    // Assinafy's notices about contracts out for signature; public, checked by their signature
    if (adminHost && url.pathname === '/webhooks/assinafy') return handleAssinafyWebhook(request, env);
    // The office area's pages; on any other host (workers.dev) there is nothing else to see
    if (url.hostname === env.ADMIN_HOST) return env.ASSETS.fetch(request);
    return new Response('Not found', { status: 404 });
  },
} satisfies ExportedHandler<Env>;

/**
 * The public /briefing form on www.9arquitetura.com.br. It only opens through a personal link
 * (?c=<token>) made in the admin area: GET /api/briefing/invite checks the link and prefills the
 * contact, POST /api/briefing stores the answers on that same row.
 */
async function handleBriefing(request: Request, env: Env, url: URL): Promise<Response> {
  const origin = request.headers.get('Origin') ?? '';
  const allowed = env.ALLOWED_ORIGINS.split(',').map((o) => o.trim());
  const cors: Record<string, string> = allowed.includes(origin)
    ? {
        'Access-Control-Allow-Origin': origin,
        'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type',
        'Access-Control-Max-Age': '86400',
        Vary: 'Origin',
      }
    : {};
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...cors } });

  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (!allowed.includes(origin)) return json({ error: 'forbidden_origin' }, 403);

  if (url.pathname === '/api/briefing/invite') {
    if (request.method !== 'GET') return json({ error: 'method_not_allowed' }, 405);
    const invite = await findInvite(env, url.searchParams.get('c'));
    if (!invite) return json({ error: 'invalid_invite' }, 404);
    return json({
      nome: invite.nome,
      saudacao: invite.saudacao,
      email: invite.email,
      telefone: invite.telefone,
      answered: invite.answered_at !== null,
      // Questions the office chose not to ask: the form skips them
      hidden: parseHidden(invite.hidden) ?? [],
    });
  }
  if (request.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);

  const raw = await request.text();
  if (raw.length > MAX_BODY_BYTES) return json({ error: 'too_large' }, 413);
  let body: { answers?: unknown; turnstileToken?: unknown; invite?: unknown };
  try {
    body = JSON.parse(raw);
  } catch {
    return json({ error: 'invalid_json' }, 400);
  }

  const human = await verifyTurnstile(
    String(body.turnstileToken ?? ''),
    env.TURNSTILE_SECRET,
    request.headers.get('CF-Connecting-IP'),
  );
  if (!human) return json({ error: 'turnstile_failed' }, 403);


  const invite = await findInvite(env, typeof body.invite === 'string' ? body.invite : null);
  if (!invite) return json({ error: 'invalid_invite' }, 404);
  if (invite.answered_at) return json({ error: 'already_answered' }, 409);

  const hidden = parseHidden(invite.hidden) ?? [];
  const cleaned = cleanAnswers(body.answers, new Set(hidden));
  if (!cleaned) return json({ error: 'invalid_answers' }, 400);
  // The contact is the one the office registered with the link (the form doesn't ask for it)
  const answers: Answers = { ...cleaned, nome: invite.nome, telefone: invite.telefone, email: invite.email };
  // Same rules as the page, so a tampered request cannot skip required questions
  const pending = pendingQuestions(answers, hidden);
  if (pending.length > 0) return json({ error: 'missing_answers', fields: pending.map((q) => q.id) }, 422);

  const id = invite.id;
  const submittedAt = new Date();
  // `answers IS NULL` keeps a double submit (two tabs) from overwriting the first one
  const saved = await env.DB.prepare(
    'UPDATE briefings SET answers = ?1, answered_at = ?2 WHERE id = ?3 AND answers IS NULL',
  )
    .bind(JSON.stringify(answers), submittedAt.toISOString(), id)
    .run();
  if (!saved.meta.changes) return json({ error: 'already_answered' }, 409);

  // The briefing is saved from here on: an email failure is recorded, not shown to the client,
  // who would otherwise send it again and create a duplicate.
  let emailError: string | null = null;
  try {
    const pdf = await briefingPdf(answers, submittedAt, hidden);
    await sendEmail(env, answers, pdf, submittedAt, id);
  } catch (e) {
    emailError = e instanceof Error ? e.message : String(e);
    console.error('briefing email failed', { id, emailError });
  }
  await env.DB.prepare('UPDATE briefings SET email_status = ?1, email_error = ?2 WHERE id = ?3')
    .bind(emailError ? 'failed' : 'sent', emailError, id)
    .run();

  return json({ ok: true, id });
}

interface Invite {
  id: string;
  nome: string;
  saudacao: string;
  email: string;
  telefone: string;
  answered_at: string | null;
  hidden: string;
}

async function findInvite(env: Env, token: string | null): Promise<Invite | null> {
  // Tokens are 32 url-safe characters (see newToken in admin.ts)
  if (!token || !/^[A-Za-z0-9_-]{32}$/.test(token)) return null;
  return env.DB.prepare('SELECT id, nome, saudacao, email, telefone, answered_at, hidden FROM briefings WHERE token = ?1')
    .bind(token)
    .first<Invite>();
}

async function verifyTurnstile(token: string, secret: string, ip: string | null): Promise<boolean> {
  if (!token || !secret) return false;
  const form = new FormData();
  form.append('secret', secret);
  form.append('response', token);
  if (ip) form.append('remoteip', ip);
  const response = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
    method: 'POST',
    body: form,
  });
  const result: { success?: boolean; 'error-codes'?: string[] } = await response.json();
  // "invalid-input-secret" here means the TURNSTILE_SECRET itself is wrong
  if (!result.success) console.warn('turnstile rejected', result['error-codes']);
  return result.success === true;
}

/** Keeps only known, asked questions with values of the expected shape, trimmed to sane sizes */
function cleanAnswers(input: unknown, hidden: Set<string>): Answers | null {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
  const text = (v: unknown) => String(v ?? '').slice(0, MAX_TEXT);
  const answers: Answers = {};
  for (const [key, value] of Object.entries(input as Record<string, unknown>)) {
    if (!KNOWN_KEYS.has(key) || hidden.has(key.replace(/_extra$/, ''))) continue;
    let clean: AnswerValue | null = null;
    if (typeof value === 'string') clean = text(value);
    else if (typeof value === 'number' && Number.isFinite(value)) clean = value;
    else if (Array.isArray(value) && value.every((v) => typeof v === 'string')) {
      clean = value.slice(0, 50).map(text);
    } else if (Array.isArray(value) && value.every((v) => v && typeof v === 'object')) {
      clean = value.slice(0, MAX_PEOPLE).map(
        (p): Person => ({
          relacao: text(p.relacao).slice(0, 40),
          nome: text(p.nome).slice(0, 200),
          idade: text(p.idade).slice(0, 20),
          ocupacao: text(p.ocupacao).slice(0, 200),
        }),
      );
    }
    if (clean !== null) answers[key] = clean;
  }
  return answers;
}

async function sendEmail(env: Env, answers: Answers, pdf: Uint8Array, submittedAt: Date, id: string): Promise<void> {
  const nome = String(answers.nome).trim();
  const email = String(answers.email).trim();
  const filename = briefingFilename(nome, submittedAt);
  // The briefing's page in the office area (the dev admin when running locally)
  const page = `${env.DEV_ADMIN_EMAIL ? 'http://localhost:5174' : `https://${env.ADMIN_HOST}`}/briefings/${id}`;
  const { subject, text, html } = briefingEmail(answers, submittedAt, filename, page);
  await sendMail(env, {
    to: env.MAIL_TO,
    // Answering the email writes straight to the client (when the office has their email)
    replyTo: email || undefined,
    subject,
    text,
    html,
    attachments: [{ filename, content: base64(pdf) }],
  });
}

function base64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}
