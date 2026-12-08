// Contracts signed through Assinafy (https://api.assinafy.com.br/v1/docs).
//
// The admin sends the contract file of a project with who signs it; Assinafy emails each person a
// link to sign. Assinafy tells us when someone signs through a webhook (POST /webhooks/assinafy,
// public, checked by its Standard Webhooks signature); opening the contract in the admin also asks
// Assinafy, so nothing depends on the webhook alone. Once everyone signed, the certified copy is kept
// as a file of the project and "Assinado em" is filled in.
//
// Secrets: ASSINAFY_API_KEY (wrangler secret). ASSINAFY_ACCOUNT_ID is the workspace id; ASSINAFY_URL
// points at the sandbox (or, in development, a stand-in server) instead of production.

import { EMAIL_RE, json, readJson } from './http';
import { fileKey, out, parseData, saveData, today, type ProjectRow } from './projects';
import { MAX_SIGNERS, MIN_SIGNERS, cleanCpf, isFileRef, parseSigners, stageOf, type FileRef } from '../../src/projects/stages';

const STAGE = 'contrato';
const MAX_NAME = 200;
const MAX_MESSAGE = 1000;
/** How old a check may be before opening the contract asks Assinafy again */
const RECHECK_MS = 60_000;
const WEBHOOK_EVENTS = [
  'signer_signed_document',
  'signer_rejected_document',
  'user_rejected_document',
  'document_ready',
  'document_expired',
];

interface AssinafyEnv {
  ASSINAFY_API_KEY?: string;
  ASSINAFY_ACCOUNT_ID?: string;
  ASSINAFY_URL?: string;
}
const settings = (env: Env) => env as unknown as AssinafyEnv;
export const assinafyConfigured = (env: Env) => !!settings(env).ASSINAFY_API_KEY && !!settings(env).ASSINAFY_ACCOUNT_ID;
const base = (env: Env) => (settings(env).ASSINAFY_URL || 'https://api.assinafy.com.br').replace(/\/$/, '');
const account = (env: Env) => settings(env).ASSINAFY_ACCOUNT_ID!;

type Status = 'pending' | 'signed' | 'rejected' | 'cancelled' | 'expired' | 'failed';

interface Signer {
  /** Assinafy's signer id */
  id: string;
  name: string;
  email: string;
  cpf: string;
  /** Their link to sign */
  url: string | null;
  signed_at: string | null;
}

interface SignatureRow {
  id: string;
  project_id: string;
  file_id: string;
  document_id: string;
  assignment_id: string | null;
  status: Status;
  signers: string;
  signed_file_id: string | null;
  unseen: number;
  event_at: string | null;
  created_by: string;
  created_at: string;
  updated_at: string;
}

const signersOf = (row: SignatureRow): Signer[] => {
  try {
    return JSON.parse(row.signers) as Signer[];
  } catch {
    return [];
  }
};

/** A row as the admin sees it */
const view = (row: SignatureRow) => ({
  id: row.id,
  project_id: row.project_id,
  file_id: row.file_id,
  status: row.status,
  signers: signersOf(row),
  signed_file_id: row.signed_file_id,
  unseen: row.unseen === 1,
  event_at: row.event_at,
  created_by: row.created_by,
  created_at: row.created_at,
  updated_at: row.updated_at,
});

class AssinafyError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

/** A call to Assinafy's API; the `data` of its answer */
async function call<T>(env: Env, method: string, path: string, body?: unknown): Promise<T> {
  const headers: Record<string, string> = { 'X-Api-Key': settings(env).ASSINAFY_API_KEY!, Accept: 'application/json' };
  let payload: BodyInit | undefined;
  if (body instanceof FormData) payload = body;
  else if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  const response = await fetch(`${base(env)}${path}`, { method, headers, body: payload });
  const text = await response.text();
  let parsed: { data?: T; message?: string; code?: string } = {};
  try {
    parsed = text ? JSON.parse(text) : {};
  } catch {
    // not JSON
  }
  if (!response.ok) {
    throw new AssinafyError(response.status, parsed.code ?? '', parsed.message ?? text.slice(0, 300));
  }
  return parsed.data as T;
}

const latest = (env: Env, projectId: string) =>
  env.DB.prepare('SELECT * FROM signatures WHERE project_id = ?1 ORDER BY created_at DESC LIMIT 1')
    .bind(projectId)
    .first<SignatureRow>();

/**
 * /api/admin/assinaturas
 *   GET                              whether it is set up, and each project's latest signature
 *   POST /<project>                  {signers: [{name, email, cpf}], message?}  sends the contract
 *   POST /<project>/atualizar        asks Assinafy how it is going
 *   POST /<project>/reenviar/<id>    emails the invitation again to a signer who hasn't signed
 *   POST /<project>/cancelar         cancels it at Assinafy
 *   POST /<project>/visto            the office saw what happened
 */
export async function handleSignatures(request: Request, env: Env, path: string, by: string): Promise<Response> {
  if (path === '' && request.method === 'GET') {
    await refreshStale(env);
    const { results } = await env.DB.prepare(
      `SELECT * FROM signatures s WHERE created_at = (SELECT MAX(created_at) FROM signatures WHERE project_id = s.project_id)`,
    ).all<SignatureRow>();
    const versions = await env.DB.prepare('SELECT * FROM contract_versions ORDER BY archived_at DESC').all<VersionRow>();
    return json({
      configured: assinafyConfigured(env),
      signatures: results.map(view),
      versions: versions.results.map(versionView),
    });
  }

  if (path === '/cota' && request.method === 'GET') {
    if (!assinafyConfigured(env)) return json({ error: 'not_configured' }, 503);
    return json({ quota: await quota(env) });
  }

  const match = path.match(/^\/([0-9a-f-]{36})(?:\/(atualizar|cancelar|visto|novo|reenviar\/([^/]+)))?$/);
  if (!match || request.method !== 'POST') return json({ error: 'not_found' }, 404);
  const [, projectId, action, signerId] = match;
  const project = await env.DB.prepare('SELECT * FROM projects WHERE id = ?1').bind(projectId).first<ProjectRow>();
  if (!project) return json({ error: 'not_found' }, 404);

  if (action === 'novo') return newContract(env, project, by);

  if (action === 'visto') {
    await env.DB.prepare('UPDATE signatures SET unseen = 0 WHERE project_id = ?1').bind(projectId).run();
    return json({ ok: true });
  }
  if (!assinafyConfigured(env)) return json({ error: 'not_configured' }, 503);

  try {
    if (!action) return await send(request, env, project, by);
    const row = await latest(env, projectId);
    if (!row) return json({ error: 'not_found' }, 404);
    if (action === 'atualizar') {
      const result = await refresh(env, row);
      return json({ signature: view(result.row), project: result.project ? out(result.project) : undefined });
    }
    if (row.status !== 'pending') return json({ error: 'not_pending' }, 409);
    if (action === 'cancelar') {
      await call(env, 'PUT', `/v1/documents/${row.document_id}/cancel`);
      const saved = await update(env, row, { status: 'cancelled' });
      console.log('signature cancelled', { project: projectId, by });
      return json({ signature: view(saved) });
    }
    // reenviar
    const signer = signersOf(row).find((s) => s.id === signerId);
    if (!signer || signer.signed_at || !row.assignment_id) return json({ error: 'not_found' }, 404);
    await call(env, 'PUT', `/v1/documents/${row.document_id}/assignments/${row.assignment_id}/signers/${signer.id}/resend`);
    console.log('signature invitation resent', { project: projectId, by });
    return json({ ok: true });
  } catch (e) {
    if (e instanceof AssinafyError) {
      console.error('assinafy failed', { project: projectId, status: e.status, code: e.code, message: e.message });
      // Over the month's documents, or a signer Assinafy won't take
      const code = e.code === 'InvalidEmail' ? 'invalid_email' : e.status === 402 || e.status === 403 ? 'quota' : 'assinafy_failed';
      return json({ error: code, detail: e.message }, 502);
    }
    throw e;
  }
}

interface VersionRow {
  id: string;
  project_id: string;
  file: string;
  signed_file: string | null;
  signers: string;
  envio: string;
  enviado: string;
  assinado: string;
  archived_at: string;
  archived_by: string;
}

const parsed = (raw: string | null) => {
  try {
    return raw ? (JSON.parse(raw) as unknown) : null;
  } catch {
    return null;
  }
};

const versionView = (row: VersionRow) => ({
  id: row.id,
  project_id: row.project_id,
  file: parsed(row.file),
  signed_file: parsed(row.signed_file),
  signers: parseSigners(row.signers),
  envio: row.envio,
  enviado: row.enviado,
  assinado: row.assinado,
  archived_at: row.archived_at,
  archived_by: row.archived_by,
});

/**
 * POST /assinaturas/<project>/novo: the current contract (file, signed copy, who signed, dates)
 * goes to the earlier contracts, and the stage starts over for a new one, with the same people
 */
async function newContract(env: Env, project: ProjectRow, by: string): Promise<Response> {
  const current = await latest(env, project.id);
  if (current?.status === 'pending') return json({ error: 'pending' }, 409);
  const data = parseData(project.dados);
  const stage = data[STAGE] ?? {};
  const field = stageOf(STAGE)!.fields.find((f) => f.sign)!;
  const file = stage[field.id];
  if (!isFileRef(file)) return json({ error: 'missing_file' }, 400);
  const signed = stage[field.sign!.signedFile];
  const str = (key: string) => (typeof stage[key] === 'string' ? (stage[key] as string) : '');

  const now = new Date().toISOString();
  await env.DB.prepare(
    `INSERT INTO contract_versions (id, project_id, file, signed_file, signers, envio, enviado, assinado, archived_at, archived_by)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)`,
  )
    .bind(
      crypto.randomUUID(), project.id, JSON.stringify(file), isFileRef(signed) ? JSON.stringify(signed) : null,
      JSON.stringify(parseSigners(stage.assinantes)), str('envio'), str('enviado'), str(field.sign!.dateField), now, by,
    )
    .run();

  // Same people, not signed yet; the rest of the stage (value) stays
  const people = parseSigners(stage.assinantes).map((s) => ({ ...s, signed: '' }));
  const next = { ...stage };
  for (const key of [field.id, field.sign!.signedFile, 'envio', field.send?.dateField ?? 'enviado', field.sign!.dateField]) {
    delete next[key];
  }
  if (people.length) next.assinantes = JSON.stringify(people);
  data[STAGE] = next;
  const saved = await saveData(env, project, data);
  console.log('contract archived for a new one', { project: project.id, by });
  const versions = await env.DB.prepare('SELECT * FROM contract_versions WHERE project_id = ?1 ORDER BY archived_at DESC')
    .bind(project.id)
    .all<VersionRow>();
  return json({ project: out(saved), versions: versions.results.map(versionView) });
}

/** Documents a month on Assinafy's free plan, when Assinafy doesn't say */
const FREE_DOCUMENTS = 10;

interface Quota {
  /** Documents still to send this cycle */
  left: number;
  limit: number;
  /** YYYY-MM-DD the allowance renews, when known */
  renews: string | null;
  /** Assinafy's own count, or the platform's (its sends this month, against the free plan) */
  source: 'assinafy' | 'platform';
}

/**
 * GET /assinaturas/cota: how many documents are left. Assinafy's plan usage when it answers; else
 * the documents this platform sent this month (Brasília), against the free plan's ten
 */
async function quota(env: Env): Promise<Quota | null> {
  try {
    const usage = await call<{
      documents_renewal_date?: string | null;
      balances?: { documents?: { balance: number | null; limit: number | null; spent: number } };
    }>(env, 'GET', `/v1/accounts/${settings(env).ASSINAFY_ACCOUNT_ID}/usage`);
    const docs = usage?.balances?.documents;
    if (docs && typeof docs.balance === 'number' && typeof docs.limit === 'number') {
      return { left: docs.balance, limit: docs.limit, renews: usage.documents_renewal_date ?? null, source: 'assinafy' };
    }
    if (docs && docs.balance === null) return null; // unlimited: nothing to count
  } catch (e) {
    console.log('assinafy usage unavailable', { status: e instanceof AssinafyError ? e.status : 'error' });
  }
  const month = new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 7);
  const from = new Date(`${month}-01T03:00:00Z`).toISOString();
  const sent = await env.DB.prepare('SELECT COUNT(*) AS n FROM signatures WHERE created_at >= ?1')
    .bind(from)
    .first<{ n: number }>();
  const [y, m] = month.split('-').map(Number);
  const next = new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 10);
  return { left: Math.max(0, FREE_DOCUMENTS - (sent?.n ?? 0)), limit: FREE_DOCUMENTS, renews: next, source: 'platform' };
}

/** The signers of a request body, checked: 2 or 3 people with a name, an email and a valid CPF */
function signersFrom(value: unknown): { name: string; email: string; cpf: string }[] | null {
  if (!Array.isArray(value) || value.length < MIN_SIGNERS || value.length > MAX_SIGNERS) return null;
  const list = value.map((v) => {
    const item = (v ?? {}) as Record<string, unknown>;
    const name = typeof item.name === 'string' ? item.name.trim().slice(0, MAX_NAME) : '';
    const email = typeof item.email === 'string' ? item.email.trim().toLowerCase() : '';
    const cpf = cleanCpf(item.cpf);
    return name && EMAIL_RE.test(email) && email.length <= MAX_NAME && cpf ? { name, email, cpf } : null;
  });
  if (list.some((s) => !s)) return null;
  const people = list as { name: string; email: string; cpf: string }[];
  // The same person twice would sign twice
  if (new Set(people.map((s) => s.email)).size !== people.length) return null;
  if (new Set(people.map((s) => s.cpf)).size !== people.length) return null;
  return people;
}

async function send(request: Request, env: Env, project: ProjectRow, by: string): Promise<Response> {
  const body = await readJson(request);
  const people = signersFrom(body?.signers);
  if (!people) return json({ error: 'invalid_signers' }, 400);
  const message = typeof body?.message === 'string' ? body.message.trim().slice(0, MAX_MESSAGE) : '';

  const current = await latest(env, project.id);
  if (current?.status === 'pending') return json({ error: 'already_pending' }, 409);

  const data = parseData(project.dados);
  const field = stageOf(STAGE)!.fields.find((f) => f.sign)!;
  const file = data[STAGE]?.[field.id];
  if (!isFileRef(file)) return json({ error: 'missing_file' }, 400);
  const object = await env.FILES.get(fileKey(project.id, file.id));
  if (!object) return json({ error: 'missing_file' }, 400);

  // The document first, under the attached file's name (the invitation's subject shows it); then
  // the people (one signer per email in the workspace, kept up to date)
  const form = new FormData();
  form.append('file', new Blob([await object.arrayBuffer()], { type: file.type || 'application/pdf' }), file.name);
  const document = await call<{ id: string }>(env, 'POST', `/v1/accounts/${account(env)}/documents`, form);

  try {
    const signers: Signer[] = [];
    for (const person of people) {
      const id = await signerId(env, person);
      signers.push({ id, name: person.name, email: person.email, cpf: person.cpf, url: null, signed_at: null });
    }
    const assignment = await call<{ id: string; signing_urls?: { signer_id: string; url: string | null }[] }>(
      env,
      'POST',
      `/v1/documents/${document.id}/assignments`,
      {
        method: 'virtual',
        signers: signers.map((s) => ({ id: s.id })),
        ...(message ? { message } : {}),
        reminder: 'weekly',
      },
    );
    for (const s of signers) s.url = assignment.signing_urls?.find((u) => u.signer_id === s.id)?.url ?? null;

    const now = new Date().toISOString();
    const id = crypto.randomUUID();
    await env.DB.prepare(
      `INSERT INTO signatures (id, project_id, file_id, document_id, assignment_id, status, signers, created_by, created_at, updated_at)
       VALUES (?1, ?2, ?3, ?4, ?5, 'pending', ?6, ?7, ?8, ?8)`,
    )
      .bind(id, project.id, file.id, document.id, assignment.id, JSON.stringify(signers), by, now)
      .run();

    // "Enviado em" today, by Assinafy, to these people
    data[STAGE] = {
      ...data[STAGE],
      [field.send?.dateField ?? 'enviado']: today(),
      envio: 'assinafy',
      assinantes: JSON.stringify(people.map((p) => ({ ...p, signed: '' }))),
    };
    const saved = await saveData(env, project, data);
    console.log('contract sent for signature', { project: project.id, signers: signers.length, by });

    // Assinafy's notices, from now on (not in development: it can't reach this computer)
    if (!env.DEV_ADMIN_EMAIL) await ensureWebhook(env).catch((e) => console.error('assinafy webhook setup failed', String(e)));

    const row = await env.DB.prepare('SELECT * FROM signatures WHERE id = ?1').bind(id).first<SignatureRow>();
    return json({ signature: view(row!), project: out(saved) }, 201);
  } catch (e) {
    // Nothing went out: the document is not left behind at Assinafy
    await call(env, 'DELETE', `/v1/documents/${document.id}`).catch(() => {});
    throw e;
  }
}

/** The workspace's signer for this email, made or updated with this name and CPF */
async function signerId(env: Env, person: { name: string; email: string; cpf: string }): Promise<string> {
  const found = await call<{ id: string; email: string | null }[]>(
    env,
    'GET',
    `/v1/accounts/${account(env)}/signers?search=${encodeURIComponent(person.email)}`,
  );
  const same = found?.find((s) => s.email?.toLowerCase() === person.email);
  const details = { full_name: person.name, email: person.email, government_id: person.cpf };
  if (same) {
    await call(env, 'PUT', `/v1/accounts/${account(env)}/signers/${same.id}`, details);
    return same.id;
  }
  return (await call<{ id: string }>(env, 'POST', `/v1/accounts/${account(env)}/signers`, details)).id;
}

const STATUS_OF: Record<string, Status> = {
  certificated: 'signed',
  rejected_by_signer: 'rejected',
  rejected_by_user: 'cancelled',
  expired: 'expired',
  failed: 'failed',
};

interface AssinafyDocument {
  id: string;
  name: string;
  status: string;
  assignment: { signers?: { id: string; completed?: boolean | null }[] } | null;
}

async function update(env: Env, row: SignatureRow, changes: Partial<SignatureRow>): Promise<SignatureRow> {
  const next = { ...row, ...changes, updated_at: new Date().toISOString() };
  await env.DB.prepare(
    `UPDATE signatures SET status = ?1, signers = ?2, signed_file_id = ?3, unseen = ?4, event_at = ?5, updated_at = ?6
     WHERE id = ?7`,
  )
    .bind(next.status, next.signers, next.signed_file_id, next.unseen, next.event_at, next.updated_at, row.id)
    .run();
  return next;
}

/**
 * Brings a signature up to date with Assinafy: who signed, and the document's state. Once all
 * signed, keeps the certified copy as the project's signed contract and fills "Assinado em".
 */
async function refresh(env: Env, row: SignatureRow): Promise<{ row: SignatureRow; project?: ProjectRow }> {
  if (row.status !== 'pending' && (row.status !== 'signed' || row.signed_file_id)) return { row };
  let doc: AssinafyDocument;
  try {
    doc = await call<AssinafyDocument>(env, 'GET', `/v1/documents/${row.document_id}`);
  } catch (e) {
    // Deleted at Assinafy (by hand, in its own app): nothing left to sign
    if (e instanceof AssinafyError && e.status === 404 && row.status === 'pending') {
      return { row: await update(env, row, { status: 'cancelled', unseen: 1, event_at: new Date().toISOString() }) };
    }
    throw e;
  }
  const now = new Date().toISOString();
  const status: Status = STATUS_OF[doc.status] ?? 'pending';
  let news = false;
  const signers = signersOf(row).map((s) => {
    const done = status === 'signed' || !!doc.assignment?.signers?.find((a) => a.id === s.id)?.completed;
    if (done && !s.signed_at) {
      news = true;
      return { ...s, signed_at: now };
    }
    return s;
  });
  if (status !== row.status) news = true;
  let saved = await update(env, row, {
    status,
    signers: JSON.stringify(signers),
    ...(news ? { unseen: 1, event_at: now } : {}),
  });

  let project: ProjectRow | undefined;
  if (status === 'signed' && !saved.signed_file_id) {
    const found = await env.DB.prepare('SELECT * FROM projects WHERE id = ?1').bind(row.project_id).first<ProjectRow>();
    const currentFile = found ? parseData(found.dados)[STAGE]?.[stageOf(STAGE)!.fields.find((f) => f.sign)!.id] : undefined;
    if (found && (!isFileRef(currentFile) || currentFile.id !== row.file_id)) {
      // The contract was replaced by a new one meanwhile: its copy isn't the project's to keep
      saved = await update(env, saved, { signed_file_id: 'replaced' });
    } else if (found) {
      project = await keepSignedCopy(env, found, row);
      const kept = parseData(project.dados)[STAGE]?.assinado_arquivo;
      saved = await update(env, saved, { signed_file_id: isFileRef(kept) ? kept.id : null });
    }
  }
  if (news) console.log('signature updated', { project: row.project_id, status });
  return { row: saved, project };
}

/** The certified PDF from Assinafy, stored as the project's signed contract */
async function keepSignedCopy(env: Env, project: ProjectRow, row: SignatureRow): Promise<ProjectRow> {
  const response = await fetch(`${base(env)}/v1/documents/${row.document_id}/download/certificated`, {
    headers: { 'X-Api-Key': settings(env).ASSINAFY_API_KEY! },
  });
  if (!response.ok || !response.body) throw new AssinafyError(response.status, '', 'download failed');
  const bytes = await response.arrayBuffer();
  const field = stageOf(STAGE)!.fields.find((f) => f.sign)!;
  const ref: FileRef = {
    id: crypto.randomUUID(),
    name: `Contrato assinado - ${project.nome}.pdf`.slice(0, 200),
    size: bytes.byteLength,
    type: 'application/pdf',
    at: new Date().toISOString(),
  };
  await env.FILES.put(fileKey(project.id, ref.id), bytes, { httpMetadata: { contentType: ref.type } });
  const data = parseData(project.dados);
  const old = data[STAGE]?.[field.sign!.signedFile];
  data[STAGE] = {
    ...data[STAGE],
    [field.sign!.signedFile]: ref,
    // "Assinado em": the day it closed, unless the office already set it
    ...(data[STAGE]?.[field.sign!.dateField] ? {} : { [field.sign!.dateField]: today() }),
  };
  const saved = await saveData(env, project, data);
  if (isFileRef(old)) await env.FILES.delete(fileKey(project.id, old.id));
  console.log('signed contract kept', { project: project.id });
  return saved;
}

/** A project deleted: a contract still out for signature is cancelled at Assinafy, and its rows go */
export async function dropSignatures(env: Env, projectId: string): Promise<void> {
  const { results } = await env.DB.prepare("SELECT * FROM signatures WHERE project_id = ?1 AND status = 'pending'")
    .bind(projectId)
    .all<SignatureRow>();
  if (assinafyConfigured(env)) {
    for (const row of results) {
      await call(env, 'PUT', `/v1/documents/${row.document_id}/cancel`).catch((e) =>
        console.error('signature cancel failed', { project: projectId, error: String(e) }),
      );
    }
  }
  await env.DB.prepare('DELETE FROM signatures WHERE project_id = ?1').bind(projectId).run();
}

/** Pending signatures checked a while ago are asked again when the admin loads them */
export async function refreshStale(env: Env): Promise<void> {
  if (!assinafyConfigured(env)) return;
  const before = new Date(Date.now() - RECHECK_MS).toISOString();
  const { results } = await env.DB.prepare(
    `SELECT * FROM signatures WHERE (status = 'pending' OR (status = 'signed' AND signed_file_id IS NULL)) AND updated_at < ?1`,
  )
    .bind(before)
    .all<SignatureRow>();
  for (const row of results) {
    await refresh(env, row).catch((e) => console.error('signature refresh failed', { project: row.project_id, error: String(e) }));
  }
}

// --- Webhook: Assinafy says something happened to a document

async function ensureWebhook(env: Env): Promise<void> {
  const stored = await env.DB.prepare('SELECT endpoint_id FROM assinafy_webhook WHERE id = 1').first();
  if (stored) return;
  const url = `https://${env.ADMIN_HOST}/webhooks/assinafy`;
  const endpoints = await call<{ id: string; url: string }[]>(env, 'GET', `/v1/accounts/${account(env)}/webhooks/endpoints`);
  let endpoint = endpoints?.find((e) => e.url === url);
  let secret: string | undefined;
  if (endpoint) {
    secret = (await call<{ secret: string }>(env, 'GET', `/v1/accounts/${account(env)}/webhooks/endpoints/${endpoint.id}/secret`))
      .secret;
  } else {
    const made = await call<{ id: string; url: string; secret?: string }>(
      env,
      'POST',
      `/v1/accounts/${account(env)}/webhooks/endpoints`,
      { url, email: env.MAIL_TO, events: WEBHOOK_EVENTS, name: 'Nove Arquitetura · admin', signing_enabled: true },
    );
    endpoint = made;
    secret = made.secret;
  }
  if (!secret) throw new Error('no webhook secret');
  await env.DB.prepare('INSERT OR REPLACE INTO assinafy_webhook (id, endpoint_id, secret, created_at) VALUES (1, ?1, ?2, ?3)')
    .bind(endpoint.id, await seal(env, secret), new Date().toISOString())
    .run();
  console.log('assinafy webhook registered');
}

const MAX_WEBHOOK_BYTES = 100_000;
const WEBHOOK_SKEW_S = 300;

/** POST /webhooks/assinafy on the admin host: checked by its signature, then the document refreshed */
export async function handleAssinafyWebhook(request: Request, env: Env): Promise<Response> {
  if (request.method !== 'POST' || !assinafyConfigured(env)) return new Response('Not found', { status: 404 });
  const raw = await request.text();
  if (raw.length > MAX_WEBHOOK_BYTES) return new Response('Too large', { status: 413 });
  const id = request.headers.get('webhook-id') ?? '';
  const timestamp = request.headers.get('webhook-timestamp') ?? '';
  const signature = request.headers.get('webhook-signature') ?? '';
  if (!id || !/^\d+$/.test(timestamp) || Math.abs(Date.now() / 1000 - Number(timestamp)) > WEBHOOK_SKEW_S) {
    return new Response('Unauthorized', { status: 401 });
  }
  const stored = await env.DB.prepare('SELECT secret FROM assinafy_webhook WHERE id = 1').first<{ secret: string }>();
  // A secret sealed with an older API key can't be opened: it is fetched again
  const secret = stored ? await open(env, stored.secret).catch(() => null) : null;
  if (stored && secret === null) {
    await env.DB.prepare('DELETE FROM assinafy_webhook WHERE id = 1').run();
    await ensureWebhook(env).catch((e) => console.error('assinafy webhook setup failed', String(e)));
  }
  if (!secret || !(await verify(secret, `${id}.${timestamp}.${raw}`, signature))) {
    console.warn('assinafy webhook refused');
    return new Response('Unauthorized', { status: 401 });
  }

  let event: { event?: string; object?: { type?: string; id?: string } } = {};
  try {
    event = JSON.parse(raw);
  } catch {
    return new Response('Bad request', { status: 400 });
  }
  const documentId = event.object?.type === 'Document' ? event.object.id : undefined;
  const row = documentId
    ? await env.DB.prepare('SELECT * FROM signatures WHERE document_id = ?1').bind(documentId).first<SignatureRow>()
    : null;
  if (row) {
    try {
      await refresh(env, row);
    } catch (e) {
      // A failure asks Assinafy to deliver again later
      console.error('assinafy webhook refresh failed', { project: row.project_id, error: String(e) });
      return new Response('Retry', { status: 503 });
    }
  }
  return new Response(null, { status: 204 });
}

const encoder = new TextEncoder();
const b64 = (bytes: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(bytes)));
const fromB64 = (text: string) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));

/** Standard Webhooks: HMAC-SHA256 of "id.timestamp.body" with the secret after "whsec_" */
async function verify(secret: string, content: string, header: string): Promise<boolean> {
  try {
    const key = await crypto.subtle.importKey('raw', fromB64(secret.replace(/^whsec_/, '')), { name: 'HMAC', hash: 'SHA-256' }, false, [
      'verify',
    ]);
    for (const part of header.split(' ')) {
      const [version, sig] = part.split(',');
      if (version !== 'v1' || !sig) continue;
      // crypto.subtle.verify compares in constant time
      if (await crypto.subtle.verify('HMAC', key, fromB64(sig), encoder.encode(content))) return true;
    }
  } catch {
    // malformed secret or signature
  }
  return false;
}

// --- The webhook secret at rest, encrypted with a key from the API key

async function aesKey(env: Env) {
  const raw = await crypto.subtle.digest('SHA-256', encoder.encode(`assinafy-webhook:${settings(env).ASSINAFY_API_KEY}`));
  return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
}

async function seal(env: Env, text: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await aesKey(env), encoder.encode(text));
  return `${b64(iv)}.${b64(data)}`;
}

async function open(env: Env, sealed: string): Promise<string> {
  const [iv, data] = sealed.split('.');
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64(iv) }, await aesKey(env), fromB64(data));
  return new TextDecoder().decode(plain);
}
