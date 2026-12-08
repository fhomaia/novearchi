// Projects API under /api/admin/projects, behind the same sign-in check as the rest of the admin API
import { EMAIL_RE, MAX_NOTES, field, json, readJson } from './http';
import { sendMail } from './resend';
import { syncProject } from './google';
import { dropSignatures } from './assinafy';
import { fileEmail, fileEmailDefaults, type FileEmailText } from './email';
import { callName, whatsappLink } from '../../src/briefing/contact';
import {
  STAGES, cleanStageData, isFileRef, originOf, stageOf, type FileRef, type StageData,
} from '../../src/projects/stages';

const MAX_FILE_BYTES = 25 * 1024 * 1024;
export const fileKey = (projectId: string, fileId: string) => `projects/${projectId}/${fileId}`;

export interface ProjectRow {
  id: string;
  created_at: string;
  updated_at: string | null;
  nome: string;
  cliente: string;
  telefone: string;
  email: string;
  endereco: string;
  origem: string;
  origem_detalhe: string;
  etapa: string;
  etapa_desde: string;
  posicao: number;
  aprovacao: number;
  obra: number;
  dados: string;
  notes: string;
}

export const parseData = (raw: string): StageData => {
  try {
    return cleanStageData(JSON.parse(raw));
  } catch {
    return {};
  }
};

/** A row as the admin app sees it: flags as booleans, stage fields as an object */
export const out = (row: ProjectRow) => ({
  ...row,
  aprovacao: row.aprovacao === 1,
  obra: row.obra === 1,
  dados: parseData(row.dados),
});

const FIRST_STAGE = STAGES[0].id;

/** The origin from a request body, with its detail only when that origin asks for one */
const originFrom = (origem: unknown, detalhe: unknown): { origem: string; origem_detalhe: string } => {
  const origin = typeof origem === 'string' ? originOf(origem) : undefined;
  return { origem: origin?.id ?? '', origem_detalhe: origin?.detail ? field(detalhe) : '' };
};

/** Top of a stage column: just above its first card */
async function topOf(env: Env, etapa: string): Promise<number> {
  const row = await env.DB.prepare('SELECT MIN(posicao) AS p FROM projects WHERE etapa = ?1')
    .bind(etapa)
    .first<{ p: number | null }>();
  return (row?.p ?? 1) - 1;
}

export async function handleProjects(request: Request, env: Env, path: string, by: string): Promise<Response> {
  if (path === '' && request.method === 'GET') {
    const { results } = await env.DB.prepare('SELECT * FROM projects ORDER BY posicao').all<ProjectRow>();
    return json({ projects: results.map(out) });
  }

  if (path === '' && request.method === 'POST') {
    const body = await readJson(request);
    if (!body) return json({ error: 'invalid_json' }, 400);
    const nome = field(body.nome);
    if (!nome) return json({ error: 'missing_name' }, 400);
    const email = field(body.email);
    if (email && !EMAIL_RE.test(email)) return json({ error: 'invalid_email' }, 400);
    const etapa = typeof body.etapa === 'string' && stageOf(body.etapa) ? body.etapa : FIRST_STAGE;
    const now = new Date().toISOString();
    const id = crypto.randomUUID();
    const origin = originFrom(body.origem, body.origem_detalhe);
    await env.DB.prepare(
      `INSERT INTO projects (id, created_at, nome, cliente, telefone, email, endereco, etapa, etapa_desde, posicao,
       aprovacao, obra, origem, origem_detalhe)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?2, ?9, ?10, ?11, ?12, ?13)`,
    )
      .bind(
        id, now, nome, field(body.cliente), field(body.telefone), email, field(body.endereco), etapa,
        await topOf(env, etapa), body.aprovacao === true ? 1 : 0, body.obra === true ? 1 : 0,
        origin.origem, origin.origem_detalhe,
      )
      .run();
    console.log('project created', { id, by });
    const row = await env.DB.prepare('SELECT * FROM projects WHERE id = ?1').bind(id).first<ProjectRow>();
    return json({ project: out(row!) }, 201);
  }

  const match = path.match(/^\/([0-9a-f-]{36})(?:\/files(?:\/([0-9a-f-]{36})(\/send(\/preview)?)?)?)?$/);
  if (!match) return json({ error: 'not_found' }, 404);
  const [, id, fileId, send, preview] = match;
  const isFiles = path.includes('/files');
  const row = await env.DB.prepare('SELECT * FROM projects WHERE id = ?1').bind(id).first<ProjectRow>();
  if (!row) return json({ error: 'not_found' }, 404);
  if (preview) return previewFile(request, env, row, fileId);
  if (send) return sendFile(request, env, row, fileId, by);
  if (isFiles) return handleFiles(request, env, row, fileId, by);

  if (request.method === 'GET') return json({ project: out(row) });

  if (request.method === 'PATCH') {
    const body = await readJson(request);
    if (!body) return json({ error: 'invalid_json' }, 400);
    const next = { ...row };
    const now = new Date().toISOString();

    if (body.nome !== undefined) next.nome = field(body.nome) || row.nome;
    for (const key of ['cliente', 'telefone', 'endereco'] as const) {
      if (body[key] !== undefined) next[key] = field(body[key]);
    }
    if (body.email !== undefined) {
      next.email = field(body.email);
      if (next.email && !EMAIL_RE.test(next.email)) return json({ error: 'invalid_email' }, 400);
    }
    if (body.notes !== undefined) {
      if (typeof body.notes !== 'string') return json({ error: 'invalid_notes' }, 400);
      next.notes = body.notes.slice(0, MAX_NOTES);
    }
    if (body.origem !== undefined || body.origem_detalhe !== undefined) {
      Object.assign(next, originFrom(body.origem ?? row.origem, body.origem_detalhe ?? row.origem_detalhe));
    }
    if (body.aprovacao !== undefined) next.aprovacao = body.aprovacao === true ? 1 : 0;
    if (body.obra !== undefined) next.obra = body.obra === true ? 1 : 0;
    // Any stage can follow any other, backwards too
    if (body.etapa !== undefined) {
      if (typeof body.etapa !== 'string' || !stageOf(body.etapa)) return json({ error: 'invalid_stage' }, 400);
      if (body.etapa !== row.etapa) {
        next.etapa = body.etapa;
        next.etapa_desde = now;
      }
    }
    if (body.posicao !== undefined) {
      if (typeof body.posicao !== 'number' || !Number.isFinite(body.posicao)) {
        return json({ error: 'invalid_position' }, 400);
      }
      next.posicao = body.posicao;
    } else if (next.etapa !== row.etapa) {
      next.posicao = await topOf(env, next.etapa);
    }
    // Fields come one stage at a time: {"dados": {"proposta": {...}}} replaces that stage's fields.
    // Attached files are left as they are: they change only through the files endpoints.
    if (body.dados !== undefined) {
      const sent = body.dados && typeof body.dados === 'object' ? (body.dados as Record<string, unknown>) : {};
      const clean = cleanStageData(sent);
      const merged = parseData(row.dados);
      for (const stageId of Object.keys(sent)) {
        const stage = stageOf(stageId);
        if (!stage) continue;
        const fields = { ...clean[stageId] };
        for (const f of stage.fields) {
          if (f.type !== 'file') continue;
          const kept = merged[stageId]?.[f.id];
          if (kept) fields[f.id] = kept;
          else delete fields[f.id];
        }
        if (Object.keys(fields).length) merged[stageId] = fields;
        else delete merged[stageId];
      }
      next.dados = JSON.stringify(merged);
    }
    // Back to Proposta (arrows, the list, the board): the client's answer is undone
    if (next.etapa === 'proposta' && row.etapa !== 'proposta') {
      const dados = parseData(next.dados);
      if (dados.proposta && ('resultado' in dados.proposta || 'respondida' in dados.proposta)) {
        const { resultado: _answer, respondida: _on, ...rest } = dados.proposta;
        if (Object.keys(rest).length) dados.proposta = rest;
        else delete dados.proposta;
        next.dados = JSON.stringify(dados);
      }
    }
    next.updated_at = now;

    await env.DB.prepare(
      `UPDATE projects SET nome = ?1, cliente = ?2, telefone = ?3, email = ?4, endereco = ?5, etapa = ?6,
       etapa_desde = ?7, posicao = ?8, aprovacao = ?9, obra = ?10, dados = ?11, notes = ?12, updated_at = ?13,
       origem = ?14, origem_detalhe = ?15
       WHERE id = ?16`,
    )
      .bind(
        next.nome, next.cliente, next.telefone, next.email, next.endereco, next.etapa, next.etapa_desde,
        next.posicao, next.aprovacao, next.obra, next.dados, next.notes, next.updated_at,
        next.origem, next.origem_detalhe, id,
      )
      .run();
    // Appointments go to Google Calendar, when connected (a failure there doesn't undo the save)
    await syncProject(env, id, next);
    return json({ project: out(next) });
  }

  if (request.method === 'DELETE') {
    await env.DB.prepare('DELETE FROM projects WHERE id = ?1').bind(id).run();
    // Its attached files go too
    const listed = await env.FILES.list({ prefix: `projects/${id}/` });
    if (listed.objects.length) await env.FILES.delete(listed.objects.map((o) => o.key));
    await env.DB.prepare('DELETE FROM file_shares WHERE project_id = ?1').bind(id).run();
    // Events made in the calendar about it stay, no longer tied to a project
    await env.DB.prepare('UPDATE events SET project_id = NULL WHERE project_id = ?1').bind(id).run();
    await dropSignatures(env, id);
    await env.DB.prepare('DELETE FROM contract_versions WHERE project_id = ?1').bind(id).run();
    // Its briefings stay, on their own
    await env.DB.prepare('UPDATE briefings SET project_id = NULL WHERE project_id = ?1').bind(id).run();
    await syncProject(env, id, null);
    console.log('project deleted', { id, by });
    return json({ ok: true });
  }

  return json({ error: 'method_not_allowed' }, 405);
}

/** Where a file field is: the stage and field ids named in the query, if that field takes files */
function fileField(url: URL): { stage: string; field: string } | null {
  const stage = stageOf(url.searchParams.get('etapa') ?? '');
  const field = stage?.fields.find((f) => f.id === url.searchParams.get('campo') && f.type === 'file');
  return stage && field ? { stage: stage.id, field: field.id } : null;
}

/** The file fields of a project that point at this file id */
function holders(data: StageData, fileId: string): { stage: string; field: string }[] {
  return Object.entries(data).flatMap(([stage, fields]) =>
    Object.entries(fields)
      .filter(([, v]) => isFileRef(v) && v.id === fileId)
      .map(([field]) => ({ stage, field })),
  );
}

export async function saveData(env: Env, row: ProjectRow, data: StageData): Promise<ProjectRow> {
  const now = new Date().toISOString();
  const dados = JSON.stringify(data);
  await env.DB.prepare('UPDATE projects SET dados = ?1, updated_at = ?2 WHERE id = ?3').bind(dados, now, row.id).run();
  return { ...row, dados, updated_at: now };
}

/**
 * POST   /projects/<id>/files?etapa=<stage>&campo=<field>  body: the file; X-File-Name: its name (URI-encoded)
 *        Stores it and puts it in that field, replacing (and deleting) the file that was there
 * GET    /projects/<id>/files/<file id>  the file, to open in the browser
 * DELETE /projects/<id>/files/<file id>  deletes it and empties the field
 */
async function handleFiles(
  request: Request, env: Env, row: ProjectRow, fileId: string | undefined, by: string,
): Promise<Response> {
  const data = parseData(row.dados);

  if (!fileId && request.method === 'POST') {
    const target = fileField(new URL(request.url));
    if (!target) return json({ error: 'invalid_field' }, 400);
    const size = Number(request.headers.get('Content-Length'));
    if (!request.body || !size) return json({ error: 'empty_file' }, 400);
    if (size > MAX_FILE_BYTES) return json({ error: 'too_large' }, 413);
    let name = 'arquivo';
    try {
      name = decodeURIComponent(request.headers.get('X-File-Name') ?? '').trim().slice(0, 200) || name;
    } catch {
      // keep the default name
    }
    const type = (request.headers.get('Content-Type') ?? 'application/octet-stream').slice(0, 100);
    const ref: FileRef = { id: crypto.randomUUID(), name, size, type, at: new Date().toISOString() };
    await env.FILES.put(fileKey(row.id, ref.id), request.body, { httpMetadata: { contentType: type } });

    const old = data[target.stage]?.[target.field];
    data[target.stage] = { ...data[target.stage], [target.field]: ref };
    // The signed copy of a contract sent by the platform: signed that day, unless a day is set
    const signedBy = stageOf(target.stage)?.fields.find((f) => f.sign?.signedFile === target.field)?.sign;
    if (signedBy && !data[target.stage][signedBy.dateField]) data[target.stage][signedBy.dateField] = today();
    const saved = await saveData(env, row, data);
    if (isFileRef(old)) await dropFile(env, row.id, old.id);
    console.log('project file uploaded', { project: row.id, file: ref.id, size, by });
    return json({ project: out(saved) }, 201);
  }

  if (!fileId) return json({ error: 'method_not_allowed' }, 405);
  const places = holders(data, fileId);
  if (!places.length) {
    // An earlier contract's file: kept, only to open
    const archived = request.method === 'GET' ? await archivedFile(env, row.id, fileId) : null;
    if (!archived) return json({ error: 'not_found' }, 404);
    const object = await env.FILES.get(fileKey(row.id, fileId));
    if (!object) return json({ error: 'not_found' }, 404);
    return fileResponse(object.body, archived);
  }

  if (request.method === 'GET') {
    const object = await env.FILES.get(fileKey(row.id, fileId));
    if (!object) return json({ error: 'not_found' }, 404);
    return fileResponse(object.body, data[places[0].stage][places[0].field] as FileRef);
  }

  if (request.method === 'DELETE') {
    for (const { stage, field } of places) {
      delete data[stage][field];
      if (!Object.keys(data[stage]).length) delete data[stage];
    }
    const saved = await saveData(env, row, data);
    await dropFile(env, row.id, fileId);
    console.log('project file deleted', { project: row.id, file: fileId, by });
    return json({ project: out(saved) });
  }

  return json({ error: 'method_not_allowed' }, 405);
}

/** A file of one of the project's earlier contracts, if this is one */
async function archivedFile(env: Env, projectId: string, fileId: string): Promise<FileRef | null> {
  const { results } = await env.DB.prepare('SELECT file, signed_file FROM contract_versions WHERE project_id = ?1')
    .bind(projectId)
    .all<{ file: string; signed_file: string | null }>();
  for (const r of results) {
    for (const raw of [r.file, r.signed_file]) {
      if (!raw) continue;
      try {
        const ref = JSON.parse(raw) as unknown;
        if (isFileRef(ref) && ref.id === fileId) return ref;
      } catch {
        // skip
      }
    }
  }
  return null;
}

/** Deletes a stored file and the secret links to it */
async function dropFile(env: Env, projectId: string, fileId: string) {
  await env.FILES.delete(fileKey(projectId, fileId));
  await env.DB.prepare('DELETE FROM file_shares WHERE project_id = ?1 AND file_id = ?2').bind(projectId, fileId).run();
}

/** 32 url-safe characters (192 random bits), like the briefing links */
function newToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_');
}

/** The secret link to a file, made once and reused while the file stays */
async function shareLink(env: Env, projectId: string, fileId: string): Promise<string> {
  const found = await env.DB.prepare('SELECT token FROM file_shares WHERE project_id = ?1 AND file_id = ?2')
    .bind(projectId, fileId)
    .first<{ token: string }>();
  let token = found?.token;
  if (!token) {
    token = newToken();
    await env.DB.prepare('INSERT INTO file_shares (token, project_id, file_id, created_at) VALUES (?1, ?2, ?3, ?4)')
      .bind(token, projectId, fileId, new Date().toISOString())
      .run();
  }
  // In development the Worker itself answers on localhost
  return `${env.DEV_ADMIN_EMAIL ? 'http://localhost:8787' : `https://${env.ADMIN_HOST}`}/p/${token}`;
}

/** Today in Brasília, as a date field stores it (YYYY-MM-DD) */
export const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());

const toBase64 = (buffer: ArrayBuffer): string => {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
};

/**
 * POST /projects/<id>/files/<file id>/send  {"via": "email" | "whatsapp"}
 * Sends an attached file to the client and records the date in the field the stage names. By email
 * it goes attached, from the office's address, with the secret link too; for WhatsApp the link
 * comes back for the admin to open the chat with the message typed in.
 */
const MAX_SUBJECT = 200;
const MAX_MESSAGE = 5000;

/** The office's rewrite of the email from a request body, trimmed to size */
function customText(body: Record<string, unknown> | null): Partial<FileEmailText> {
  const text = (value: unknown, max: number) => (typeof value === 'string' ? value.slice(0, max) : undefined);
  return { subject: text(body?.subject, MAX_SUBJECT), hello: text(body?.hello, MAX_SUBJECT), message: text(body?.message, MAX_MESSAGE) };
}

/**
 * POST /projects/<id>/files/<file id>/send/preview  {subject?, hello?, message?}
 * The email as the client would get it (with a stand-in for the secret link) and the standard wording
 */
/**
 * Who a file's email goes to: for the contract, the people who sign it (as saved in the stage);
 * otherwise the project's client
 */
function recipients(row: ProjectRow): string[] {
  // The people who sign are Assinafy's; by the platform it goes to the client
  return EMAIL_RE.test(row.email) ? [row.email] : [];
}

async function previewFile(request: Request, env: Env, row: ProjectRow, fileId: string): Promise<Response> {
  if (request.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
  const body = await readJson(request);
  const data = parseData(row.dados);
  const place = holders(data, fileId)[0];
  const send = place && stageOf(place.stage)?.fields.find((f) => f.id === place.field)?.send;
  if (!place || !send) return json({ error: 'not_found' }, 404);
  const ref = data[place.stage][place.field] as FileRef;
  const base = env.DEV_ADMIN_EMAIL ? 'http://localhost:8787' : `https://${env.ADMIN_HOST}`;
  const { subject, html } = fileEmail(callName(row.cliente), send, row.nome, `${base}/p/link-exclusivo`, customText(body));
  return json({
    to: recipients(row).join(', '),
    attachment: ref.name,
    subject,
    html,
    defaults: fileEmailDefaults(callName(row.cliente), send, row.nome),
  });
}

async function sendFile(request: Request, env: Env, row: ProjectRow, fileId: string, by: string): Promise<Response> {
  if (request.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
  const body = await readJson(request);
  const via = body?.via;
  if (via !== 'email' && via !== 'whatsapp') return json({ error: 'invalid_via' }, 400);

  const data = parseData(row.dados);
  const place = holders(data, fileId)[0];
  const send = place && stageOf(place.stage)?.fields.find((f) => f.id === place.field)?.send;
  if (!place || !send) return json({ error: 'not_found' }, 404);
  const ref = data[place.stage][place.field] as FileRef;

  if (via === 'whatsapp' && !whatsappLink(row.telefone)) return json({ error: 'missing_phone' }, 400);
  const to = recipients(row);
  if (via === 'email' && !to.length) return json({ error: 'missing_email' }, 400);
  const link = await shareLink(env, row.id, fileId);

  if (via === 'email') {
    const object = await env.FILES.get(fileKey(row.id, fileId));
    if (!object) return json({ error: 'not_found' }, 404);
    const { subject, text, html } = fileEmail(callName(row.cliente), send, row.nome, link, customText(body));
    try {
      await sendMail(env, {
        to,
        replyTo: env.MAIL_TO,
        subject,
        text,
        html,
        attachments: [{ filename: ref.name, content: toBase64(await object.arrayBuffer()) }],
      });
    } catch (e) {
      console.error('file email failed', { project: row.id, error: e instanceof Error ? e.message : String(e) });
      return json({ error: 'email_failed' }, 502);
    }
  }

  // A file that could go for e-signature records it went by hand instead
  const signable = !!stageOf(place.stage)?.fields.find((f) => f.id === place.field)?.sign;
  data[place.stage] = { ...data[place.stage], [send.dateField]: today(), ...(signable ? { envio: via } : {}) };
  const saved = await saveData(env, row, data);
  console.log('project file sent', { project: row.id, file: fileId, via, by });
  return json({ project: out(saved), link, to });
}

/**
 * GET /p/<token> on the admin host, outside Access: the file behind a secret link, for the client.
 * Only PDFs and pictures open in the browser; anything else downloads.
 */
export async function handleShare(env: Env, token: string): Promise<Response> {
  const gone = () =>
    new Response('Este link não está mais disponível. Fale com a Nove Arquitetura para receber um novo.', {
      status: 404,
      headers: { 'Content-Type': 'text/plain; charset=utf-8', 'X-Robots-Tag': 'noindex' },
    });
  if (!/^[A-Za-z0-9_-]{32}$/.test(token)) return gone();
  const share = await env.DB.prepare('SELECT project_id, file_id FROM file_shares WHERE token = ?1')
    .bind(token)
    .first<{ project_id: string; file_id: string }>();
  if (!share) return gone();
  const row = await env.DB.prepare('SELECT dados FROM projects WHERE id = ?1').bind(share.project_id).first<{ dados: string }>();
  const place = row && holders(parseData(row.dados), share.file_id)[0];
  const object = place && (await env.FILES.get(fileKey(share.project_id, share.file_id)));
  if (!row || !place || !object) return gone();
  const ref = parseData(row.dados)[place.stage][place.field] as FileRef;
  return fileResponse(object.body, ref);
}

/** A stored file as a response: PDFs and pictures inline, anything else as a sandboxed download */
function fileResponse(body: ReadableStream, ref: FileRef): Response {
  const viewable = /^(application\/pdf|image\/(png|jpeg|gif|webp))$/.test(ref.type);
  return new Response(body, {
    headers: {
      'Content-Type': viewable ? ref.type : 'application/octet-stream',
      'Content-Disposition': `${viewable ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(ref.name)}`,
      // Chrome won't show a PDF under the sandbox policy; its PDF viewer is isolated from the site anyway
      ...(ref.type === 'application/pdf' ? {} : { 'Content-Security-Policy': 'sandbox' }),
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
      'X-Robots-Tag': 'noindex',
    },
  });
}
