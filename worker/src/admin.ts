// Admin API under /api/admin/*, used by the office area at admin.9arquitetura.com.br
import { type Answers } from '../../src/briefing/questions';
import { adminEmail } from './access';
import { briefingPdf } from './pdf';
import { briefingFilename } from './email';

const MAX_NOTES = 20_000;
const MAX_FIELD = 200;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

interface BriefingRow {
  id: string;
  token: string | null;
  created_at: string;
  sent_at: string | null;
  answered_at: string | null;
  seen_at: string | null;
  nome: string;
  email: string;
  telefone: string;
  answers: string | null;
  email_status: string;
  notes: string;
  updated_at: string | null;
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });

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

const readJson = async (request: Request): Promise<Record<string, unknown> | null> => {
  try {
    const body = await request.json();
    return body && typeof body === 'object' && !Array.isArray(body) ? (body as Record<string, unknown>) : null;
  } catch {
    return null;
  }
};

const field = (value: unknown) => (typeof value === 'string' ? value.trim().slice(0, MAX_FIELD) : '');

export async function handleAdmin(request: Request, env: Env, path: string): Promise<Response> {
  const email = await adminEmail(request, env);
  if (!email) return json({ error: 'unauthorized' }, 401);

  // The Access cookie goes along with cross-site requests too: changes must come from our own page
  if (request.method !== 'GET') {
    const allowed = [`https://${env.ADMIN_HOST}`, ...(env.DEV_ADMIN_EMAIL ? ['http://localhost:5174'] : [])];
    if (!allowed.includes(request.headers.get('Origin') ?? '')) return json({ error: 'forbidden_origin' }, 403);
  }

  if (path === '/me' && request.method === 'GET') {
    // In production the name comes from Google through Access (see accessName in the admin app)
    return json({ email, name: env.DEV_ADMIN_EMAIL ? env.DEV_ADMIN_NAME ?? null : null });
  }

  if (path === '/briefings' && request.method === 'GET') {
    const { results } = await env.DB.prepare(
      `SELECT id, token, created_at, sent_at, answered_at, seen_at, nome, email, telefone, answers,
              email_status, updated_at
       FROM briefings ORDER BY COALESCE(answered_at, created_at) DESC`,
    ).all<BriefingRow>();
    return json({
      briefings: results.map(({ answers, ...row }) => ({ ...row, ...summary(parseAnswers(answers)) })),
    });
  }

  // A new client: the row waits for the answers that will come through the personal link
  if (path === '/briefings' && request.method === 'POST') {
    const body = await readJson(request);
    if (!body) return json({ error: 'invalid_json' }, 400);
    const nome = field(body.nome);
    const telefone = field(body.telefone);
    const mail = field(body.email);
    if (!nome) return json({ error: 'missing_name' }, 400);
    // The form doesn't ask for contact any more: the office needs at least one way to reach them
    if (!telefone && !mail) return json({ error: 'missing_contact' }, 400);
    if (mail && !EMAIL_RE.test(mail)) return json({ error: 'invalid_email' }, 400);
    const id = crypto.randomUUID();
    await env.DB.prepare(
      `INSERT INTO briefings (id, token, created_at, nome, email, telefone) VALUES (?1, ?2, ?3, ?4, ?5, ?6)`,
    )
      .bind(id, newToken(), new Date().toISOString(), nome, mail, telefone)
      .run();
    console.log('briefing invite created', { id, by: email });
    return json({ id }, 201);
  }

  const match = path.match(/^\/briefings\/([0-9a-f-]{36})(\/pdf)?$/);
  if (!match) return json({ error: 'not_found' }, 404);
  const [, id, pdf] = match;
  const row = await env.DB.prepare('SELECT * FROM briefings WHERE id = ?1').bind(id).first<BriefingRow>();
  if (!row) return json({ error: 'not_found' }, 404);

  if (pdf) {
    if (request.method !== 'GET') return json({ error: 'method_not_allowed' }, 405);
    const answers = withContact(row);
    if (!answers || !row.answered_at) return json({ error: 'not_answered' }, 404);
    const answeredAt = new Date(row.answered_at);
    return new Response(await briefingPdf(answers, answeredAt), {
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `inline; filename="${briefingFilename(row.nome, answeredAt)}"`,
        'Cache-Control': 'no-store',
      },
    });
  }

  if (request.method === 'GET') {
    return json({ briefing: { ...row, answers: withContact(row) } });
  }

  if (request.method === 'PATCH') {
    const body = await readJson(request);
    if (!body) return json({ error: 'invalid_json' }, 400);
    const now = new Date().toISOString();
    let { notes, sent_at, seen_at, nome, email: mail, telefone } = row;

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
    if (body.telefone !== undefined) telefone = field(body.telefone);
    if (body.email !== undefined) {
      mail = field(body.email);
      if (mail && !EMAIL_RE.test(mail)) return json({ error: 'invalid_email' }, 400);
    }
    if (!telefone && !mail) return json({ error: 'missing_contact' }, 400);

    await env.DB.prepare(
      `UPDATE briefings SET notes = ?1, sent_at = ?2, seen_at = ?3, nome = ?4, email = ?5, telefone = ?6,
       updated_at = ?7 WHERE id = ?8`,
    )
      .bind(notes, sent_at, seen_at, nome, mail, telefone, now, id)
      .run();
    return json({ ok: true, notes, sent_at, seen_at, nome, email: mail, telefone, updated_at: now });
  }

  if (request.method === 'DELETE') {
    await env.DB.prepare('DELETE FROM briefings WHERE id = ?1').bind(id).run();
    console.log('briefing deleted', { id, by: email });
    return json({ ok: true });
  }

  return json({ error: 'method_not_allowed' }, 405);
}
