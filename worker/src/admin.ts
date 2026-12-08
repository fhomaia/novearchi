// Admin API under /api/admin/*, used by the office area at admin.9arquitetura.com.br
import { type Answers } from '../../src/briefing/questions';
import { adminEmail, allowedEmails } from './access';
import { briefingPdf } from './pdf';
import { briefingFilename, inviteEmail } from './email';
import { sendMail } from './resend';
import { callName } from '../../src/briefing/contact';
import { EMAIL_RE, MAX_NOTES, field, json, readJson } from './http';
import { handleProjects } from './projects';
import { handleGoogle } from './google';
import { handleEvents } from './events';
import { handleSignatures } from './assinafy';
import { ALL_QUESTIONS, minutesFor, parseHidden, visibleQuestions } from '../../src/briefing/visibility';


interface BriefingRow {
  id: string;
  token: string | null;
  created_at: string;
  sent_at: string | null;
  answered_at: string | null;
  seen_at: string | null;
  nome: string;
  saudacao: string;
  email: string;
  telefone: string;
  answers: string | null;
  email_status: string;
  notes: string;
  hidden: string;
  updated_at: string | null;
  /** The project it was sent from (its Levantamento stage), if any */
  project_id: string | null;
}

const parseAnswers = (raw: string | null): Answers | null => {
  if (raw === null) return null;
  try {
    return JSON.parse(raw) as Answers;
  } catch {
    return {};
  }
};

/** The few answers the list shows, so it does not ship every full briefing */
const summary = (answers: Answers | null) => ({
  orcamento: answers?.orcamento ?? null,
  orcamento_extra: answers?.orcamento_extra ?? null,
  inicio: answers?.inicio ?? null,
  estilo: answers?.estilo ?? null,
});

/** Answers with the contact as the office keeps it now (it may have been fixed after answering) */
const withContact = (row: BriefingRow): Answers | null => {
  const answers = parseAnswers(row.answers);
  return answers && { ...answers, nome: row.nome, telefone: row.telefone, email: row.email };
};

/** 32 url-safe characters (192 random bits): the secret part of a personal link */
function newToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_');
}


/** The hidden-questions list from a request body: null when invalid or when it hides everything */
const hiddenFrom = (value: unknown): string[] | null => {
  const list = parseHidden(value);
  return list && list.length < ALL_QUESTIONS.length ? list : null;
};

/** Answers the profile charts count (see admin/src/pages/Profile.tsx) */
const PROFILE_KEYS = [
  'orcamento', 'orcamento_extra', 'inicio', 'tom', 'materiais', 'setor', 'ambiente', 'estilo',
  'animais', 'bar', 'almoca', 'plantas', 'armarios', 'curteVaranda',
];


export async function handleAdmin(request: Request, env: Env, path: string): Promise<Response> {
  const email = await adminEmail(request, env);
  if (!email) return json({ error: 'unauthorized' }, 401);

  // The Access cookie goes along with cross-site requests too: changes must come from our own page
  if (request.method !== 'GET') {
    const allowed = [`https://${env.ADMIN_HOST}`, ...(env.DEV_ADMIN_EMAIL ? ['http://localhost:5174'] : [])];
    if (!allowed.includes(request.headers.get('Origin') ?? '')) return json({ error: 'forbidden_origin' }, 403);
  }

  // The login button lands here: Access guards /api/*, so reaching this means the Google sign-in is
  // done and the session cookie is set; go on to the home page
  if (path === '/login' && request.method === 'GET') {
    return new Response(null, { status: 302, headers: { Location: '/', 'Cache-Control': 'no-store' } });
  }

  if (path === '/me' && request.method === 'GET') {
    // In production the name comes from Google through Access (see accessName in the admin app)
    // The team, in a fixed order (the calendar gives each one a colour by it), with the names known
    const { results } = await env.DB.prepare('SELECT email, name FROM team_names').all<{ email: string; name: string }>();
    const names = new Map(results.map((r) => [r.email, r.name]));
    return json({
      email,
      name: env.DEV_ADMIN_EMAIL ? env.DEV_ADMIN_NAME ?? null : null,
      team: [...allowedEmails(env)].sort().map((e) => ({ email: e, name: names.get(e) ?? null })),
    });
  }

  // The signed-in member's name, as the admin app read it from Google at sign-in
  if (path === '/me/name' && request.method === 'PUT') {
    const body = await readJson(request);
    const name = field(body?.name);
    if (!name) return json({ error: 'missing_name' }, 400);
    await env.DB.prepare(
      `INSERT INTO team_names (email, name, updated_at) VALUES (?1, ?2, ?3)
       ON CONFLICT (email) DO UPDATE SET name = ?2, updated_at = ?3`,
    )
      .bind(email, name, new Date().toISOString())
      .run();
    return json({ ok: true });
  }

  if (path === '/briefings' && request.method === 'GET') {
    const { results } = await env.DB.prepare(
      `SELECT id, token, created_at, sent_at, answered_at, seen_at, nome, email, telefone, answers,
              email_status, updated_at, hidden, project_id
       FROM briefings ORDER BY COALESCE(answered_at, created_at) DESC`,
    ).all<BriefingRow>();
    return json({
      briefings: results.map(({ answers, hidden, ...row }) => ({
        ...row,
        ...summary(parseAnswers(answers)),
        hidden: parseHidden(hidden) ?? [],
      })),
    });
  }

  if (path === '/assinaturas' || path.startsWith('/assinaturas/')) {
    return handleSignatures(request, env, path.slice('/assinaturas'.length), email);
  }

  if (path === '/events' || path.startsWith('/events/')) {
    return handleEvents(request, env, path.slice('/events'.length), email);
  }

  if (path === '/google' || path.startsWith('/google/')) {
    return handleGoogle(request, env, path.slice('/google'.length), email);
  }

  if (path === '/projects' || path.startsWith('/projects/')) {
    return handleProjects(request, env, path.slice('/projects'.length), email);
  }

  // Client profile charts: only the answers they count, never names or contacts
  if (path === '/profile' && request.method === 'GET') {
    const { results } = await env.DB.prepare(
      'SELECT token, created_at, sent_at, answered_at, answers FROM briefings',
    ).all<Pick<BriefingRow, 'token' | 'created_at' | 'sent_at' | 'answered_at' | 'answers'>>();
    return json({
      rows: results.map(({ token, answers, ...row }) => {
        const all = parseAnswers(answers);
        const people = all?.moradores;
        const first = Array.isArray(people) && typeof people[0] === 'object' ? (people[0] as { idade?: string }) : null;
        return {
          ...row,
          invited: token !== null,
          idade: first?.idade ?? null,
          answers: all && Object.fromEntries(PROFILE_KEYS.filter((k) => k in all).map((k) => [k, all[k]])),
        };
      }),
    });
  }

  // A new client: the row waits for the answers that will come through the personal link
  if (path === '/briefings' && request.method === 'POST') {
    const body = await readJson(request);
    if (!body) return json({ error: 'invalid_json' }, 400);
    const nome = field(body.nome);
    const saudacao = field(body.saudacao);
    const telefone = field(body.telefone);
    const mail = field(body.email);
    if (!nome) return json({ error: 'missing_name' }, 400);
    // The form doesn't ask for contact any more: the office needs at least one way to reach them
    if (!telefone && !mail) return json({ error: 'missing_contact' }, 400);
    if (mail && !EMAIL_RE.test(mail)) return json({ error: 'invalid_email' }, 400);
    const hidden = body.hidden === undefined ? [] : hiddenFrom(body.hidden);
    if (!hidden) return json({ error: 'invalid_hidden' }, 400);
    // Sent from a project's Levantamento: it belongs to that project
    let projectId: string | null = null;
    if (body.project_id !== undefined && body.project_id !== null) {
      const found =
        typeof body.project_id === 'string' &&
        (await env.DB.prepare('SELECT id FROM projects WHERE id = ?1').bind(body.project_id).first<{ id: string }>());
      if (!found) return json({ error: 'invalid_project' }, 400);
      projectId = found.id;
    }
    const id = crypto.randomUUID();
    const token = newToken();
    await env.DB.prepare(
      `INSERT INTO briefings (id, token, created_at, nome, saudacao, email, telefone, hidden, project_id)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)`,
    )
      .bind(id, token, new Date().toISOString(), nome, saudacao, mail, telefone, JSON.stringify(hidden), projectId)
      .run();
    console.log('briefing invite created', { id, by: email });
    // The token lets the admin send the link right away ("Criar e enviar")
    return json({ id, token }, 201);
  }

  const match = path.match(/^\/briefings\/([0-9a-f-]{36})(\/pdf|\/email)?$/);
  if (!match) return json({ error: 'not_found' }, 404);
  const [, id, sub] = match;
  const pdf = sub === '/pdf';
  const row = await env.DB.prepare('SELECT * FROM briefings WHERE id = ?1').bind(id).first<BriefingRow>();
  if (!row) return json({ error: 'not_found' }, 404);

  if (pdf) {
    if (request.method !== 'GET') return json({ error: 'method_not_allowed' }, 405);
    const answers = withContact(row);
    if (!answers || !row.answered_at) return json({ error: 'not_answered' }, 404);
    const answeredAt = new Date(row.answered_at);
    return new Response(await briefingPdf(answers, answeredAt, parseHidden(row.hidden) ?? []), {
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `inline; filename="${briefingFilename(row.nome, answeredAt)}"`,
        'Cache-Control': 'no-store',
      },
    });
  }

  // Sends the personal link to the client from the office's address; replies go to the office
  if (sub === '/email') {
    if (request.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
    if (!row.token || row.answered_at) return json({ error: 'not_sendable' }, 409);
    if (!EMAIL_RE.test(row.email)) return json({ error: 'missing_email' }, 400);
    const hidden = parseHidden(row.hidden) ?? [];
    const link = `${env.FORM_URL}?c=${row.token}`;
    const { subject, text, html } = inviteEmail(callName(row.nome, row.saudacao), link, minutesFor(visibleQuestions(hidden).length));
    try {
      await sendMail(env, { to: row.email, replyTo: env.MAIL_TO, subject, text, html });
    } catch (e) {
      console.error('invite email failed', { id, error: e instanceof Error ? e.message : String(e) });
      return json({ error: 'email_failed' }, 502);
    }
    const now = new Date().toISOString();
    const sentAt = row.sent_at ?? now;
    await env.DB.prepare('UPDATE briefings SET sent_at = ?1, updated_at = ?2 WHERE id = ?3').bind(sentAt, now, id).run();
    console.log('invite emailed', { id, by: email });
    return json({ ok: true, sent_at: sentAt, updated_at: now });
  }

  if (request.method === 'GET') {
    return json({ briefing: { ...row, answers: withContact(row), hidden: parseHidden(row.hidden) ?? [] } });
  }

  if (request.method === 'PATCH') {
    const body = await readJson(request);
    if (!body) return json({ error: 'invalid_json' }, 400);
    const now = new Date().toISOString();
    let { notes, sent_at, seen_at, nome, saudacao, email: mail, telefone } = row;
    let hidden = row.hidden;

    if (body.notes !== undefined) {
      if (typeof body.notes !== 'string') return json({ error: 'invalid_notes' }, 400);
      notes = body.notes.slice(0, MAX_NOTES);
    }
    // true when the link goes out (first time only), false to undo a mistaken mark
    if (body.sent !== undefined) sent_at = body.sent === true ? sent_at ?? now : null;
    // Opening an answered briefing clears its "new" badge
    if (body.seen === true && row.answered_at) seen_at = seen_at ?? now;
    // The office owns the contact (the form doesn't ask for it), so it can be fixed at any time
    if (body.nome !== undefined) nome = field(body.nome) || nome;
    if (body.saudacao !== undefined) saudacao = field(body.saudacao);
    if (body.telefone !== undefined) telefone = field(body.telefone);
    if (body.email !== undefined) {
      mail = field(body.email);
      if (mail && !EMAIL_RE.test(mail)) return json({ error: 'invalid_email' }, 400);
    }
    if (!telefone && !mail) return json({ error: 'missing_contact' }, 400);
    // The questions can change until the client answers; after that they are what was asked
    if (body.hidden !== undefined) {
      if (row.answered_at) return json({ error: 'already_answered' }, 409);
      const list = hiddenFrom(body.hidden);
      if (!list) return json({ error: 'invalid_hidden' }, 400);
      hidden = JSON.stringify(list);
    }

    await env.DB.prepare(
      `UPDATE briefings SET notes = ?1, sent_at = ?2, seen_at = ?3, nome = ?4, email = ?5, telefone = ?6,
       hidden = ?7, updated_at = ?8, saudacao = ?9 WHERE id = ?10`,
    )
      .bind(notes, sent_at, seen_at, nome, mail, telefone, hidden, now, saudacao, id)
      .run();
    return json({
      ok: true, notes, sent_at, seen_at, nome, saudacao, email: mail, telefone,
      hidden: parseHidden(hidden) ?? [], updated_at: now,
    });
  }

  if (request.method === 'DELETE') {
    await env.DB.prepare('DELETE FROM briefings WHERE id = ?1').bind(id).run();
    console.log('briefing deleted', { id, by: email });
    return json({ ok: true });
  }

  return json({ error: 'method_not_allowed' }, 405);
}
