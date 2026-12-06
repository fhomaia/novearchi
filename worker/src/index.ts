import { chapters, type AnswerValue, type Answers, type Person } from '../../src/briefing/questions';
import { pendingQuestions } from '../../src/briefing/answers';
import { briefingPdf } from './pdf';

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
    const origin = request.headers.get('Origin') ?? '';
    const allowed = env.ALLOWED_ORIGINS.split(',').map((o) => o.trim());
    const cors: Record<string, string> = allowed.includes(origin)
      ? {
          'Access-Control-Allow-Origin': origin,
          'Access-Control-Allow-Methods': 'POST, OPTIONS',
          'Access-Control-Allow-Headers': 'Content-Type',
          'Access-Control-Max-Age': '86400',
          Vary: 'Origin',
        }
      : {};
    const json = (body: unknown, status = 200) =>
      new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...cors } });

    if (url.pathname !== '/api/briefing') return json({ error: 'not_found' }, 404);
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    if (request.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
    if (!allowed.includes(origin)) return json({ error: 'forbidden_origin' }, 403);

    const raw = await request.text();
    if (raw.length > MAX_BODY_BYTES) return json({ error: 'too_large' }, 413);
    let body: { answers?: unknown; turnstileToken?: unknown };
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

    const answers = cleanAnswers(body.answers);
    if (!answers) return json({ error: 'invalid_answers' }, 400);
    // Same rules as the page, so a tampered request cannot skip required questions
    const pending = pendingQuestions(answers);
    if (pending.length > 0) return json({ error: 'missing_answers', fields: pending.map((q) => q.id) }, 422);

    const id = crypto.randomUUID();
    const submittedAt = new Date();
    await env.DB.prepare(
      `INSERT INTO briefings (id, created_at, nome, email, telefone, answers)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6)`,
    )
      .bind(
        id,
        submittedAt.toISOString(),
        String(answers.nome),
        String(answers.email).trim(),
        String(answers.telefone),
        JSON.stringify(answers),
      )
      .run();

    // The briefing is saved from here on: an email failure is recorded, not shown to the client,
    // who would otherwise send it again and create a duplicate.
    let emailError: string | null = null;
    try {
      const pdf = await briefingPdf(answers, submittedAt);
      await sendEmail(env, answers, pdf, submittedAt);
    } catch (e) {
      emailError = e instanceof Error ? e.message : String(e);
      console.error('briefing email failed', { id, emailError });
    }
    await env.DB.prepare('UPDATE briefings SET email_status = ?1, email_error = ?2 WHERE id = ?3')
      .bind(emailError ? 'failed' : 'sent', emailError, id)
      .run();

    return json({ ok: true, id });
  },
} satisfies ExportedHandler<Env>;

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

/** Keeps only known questions with values of the expected shape, trimmed to sane sizes */
function cleanAnswers(input: unknown): Answers | null {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
  const text = (v: unknown) => String(v ?? '').slice(0, MAX_TEXT);
  const answers: Answers = {};
  for (const [key, value] of Object.entries(input as Record<string, unknown>)) {
    if (!KNOWN_KEYS.has(key)) continue;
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

async function sendEmail(env: Env, answers: Answers, pdf: Uint8Array, submittedAt: Date): Promise<void> {
  const nome = String(answers.nome).trim();
  const email = String(answers.email).trim();
  const telefone = String(answers.telefone).trim();
  const day = submittedAt.toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
  const filename = `briefing-${slug(nome)}-${day}.pdf`;

  if (!env.RESEND_API_KEY) {
    // Local development without a key: show what would go out
    console.log('[dev] would email', { to: env.MAIL_TO, subject: `Novo briefing: ${nome}`, filename });
    return;
  }

  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: env.MAIL_FROM,
      to: [env.MAIL_TO],
      // Answering the email writes straight to the client
      reply_to: email,
      subject: `Novo briefing: ${nome}`,
      text: `${nome} enviou o briefing do projeto. As respostas estão no PDF em anexo.\n\n`
        + `Telefone: ${telefone}\nE-mail: ${email}\n\nPara responder ao cliente, é só responder este e-mail.`,
      html: `<p><strong>${escapeHtml(nome)}</strong> enviou o briefing do projeto. As respostas estão no PDF em anexo.</p>`
        + `<p>Telefone: ${escapeHtml(telefone)}<br>E-mail: ${escapeHtml(email)}</p>`
        + '<p>Para responder ao cliente, é só responder este e-mail.</p>',
      attachments: [{ filename, content: base64(pdf) }],
    }),
  });
  if (!response.ok) throw new Error(`Resend ${response.status}: ${(await response.text()).slice(0, 500)}`);
}

function slug(text: string): string {
  return (
    text
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 60) || 'cliente'
  );
}

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

function base64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}
