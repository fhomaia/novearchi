// Events made straight in the admin's calendar (a supplier visit, a site meeting, anything), apart from
// the projects' own appointments. They go to Google Calendar like those (see syncEvent).

import { MAX_FIELD, MAX_NOTES, field, json, readJson } from './http';
import { syncEvent, type SyncEvent } from './google';
import { parseGuests, validWhen } from '../../src/projects/stages';

interface EventRow extends SyncEvent {
  created_at: string;
  updated_at: string | null;
  created_by: string;
}

const MAX_TITLE = 200;

/**
 * GET    /events          every event
 * POST   /events          {titulo, quando, local?, notas?, convidados?, project_id?}
 * PATCH  /events/<id>     any of those
 * DELETE /events/<id>
 */
export async function handleEvents(request: Request, env: Env, path: string, by: string): Promise<Response> {
  if (path === '' && request.method === 'GET') {
    const { results } = await env.DB.prepare('SELECT * FROM events ORDER BY quando').all<EventRow>();
    return json({ events: results });
  }

  if (path === '' && request.method === 'POST') {
    const body = await readJson(request);
    if (!body) return json({ error: 'invalid_json' }, 400);
    const checked = await check(env, body, null);
    if ('error' in checked) return json(checked, 400);
    const row: EventRow = { id: crypto.randomUUID(), created_at: new Date().toISOString(), updated_at: null, created_by: by, ...checked };
    await env.DB.prepare(
      `INSERT INTO events (id, created_at, created_by, titulo, quando, local, notas, convidados, project_id)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)`,
    )
      .bind(row.id, row.created_at, by, row.titulo, row.quando, row.local, row.notas, row.convidados, row.project_id)
      .run();
    console.log('event created', { id: row.id, by });
    await syncEvent(env, row.id, row);
    return json({ event: row }, 201);
  }

  const match = path.match(/^\/([0-9a-f-]{36})$/);
  if (!match) return json({ error: 'not_found' }, 404);
  const id = match[1];
  const row = await env.DB.prepare('SELECT * FROM events WHERE id = ?1').bind(id).first<EventRow>();
  if (!row) return json({ error: 'not_found' }, 404);

  if (request.method === 'PATCH') {
    const body = await readJson(request);
    if (!body) return json({ error: 'invalid_json' }, 400);
    const checked = await check(env, body, row);
    if ('error' in checked) return json(checked, 400);
    const next: EventRow = { ...row, ...checked, updated_at: new Date().toISOString() };
    await env.DB.prepare(
      `UPDATE events SET titulo = ?1, quando = ?2, local = ?3, notas = ?4, project_id = ?5, updated_at = ?6,
       convidados = ?7 WHERE id = ?8`,
    )
      .bind(next.titulo, next.quando, next.local, next.notas, next.project_id, next.updated_at, next.convidados, id)
      .run();
    await syncEvent(env, id, next);
    return json({ event: next });
  }

  if (request.method === 'DELETE') {
    await env.DB.prepare('DELETE FROM events WHERE id = ?1').bind(id).run();
    await syncEvent(env, id, null);
    console.log('event deleted', { id, by });
    return json({ ok: true });
  }

  return json({ error: 'method_not_allowed' }, 405);
}

/** The event's fields from a request body, on top of the stored ones when editing */
async function check(
  env: Env,
  body: Record<string, unknown>,
  row: EventRow | null,
): Promise<Pick<EventRow, 'titulo' | 'quando' | 'local' | 'notas' | 'convidados' | 'project_id'> | { error: string }> {
  const titulo = body.titulo !== undefined ? field(body.titulo).slice(0, MAX_TITLE) : row?.titulo ?? '';
  if (!titulo) return { error: 'missing_title' };
  const quando = body.quando !== undefined ? body.quando : row?.quando;
  if (!validWhen(quando)) return { error: 'invalid_when' };
  const local = body.local !== undefined ? field(body.local).slice(0, MAX_FIELD) : row?.local ?? '';
  const notas = body.notas !== undefined ? (typeof body.notas === 'string' ? body.notas.slice(0, MAX_NOTES) : '') : row?.notas ?? '';
  const convidados = body.convidados !== undefined ? parseGuests(body.convidados).join(',') : row?.convidados ?? '';
  let project_id = body.project_id !== undefined ? body.project_id : row?.project_id ?? null;
  if (project_id === '' ) project_id = null;
  if (project_id !== null) {
    if (typeof project_id !== 'string') return { error: 'invalid_project' };
    const exists = await env.DB.prepare('SELECT 1 FROM projects WHERE id = ?1').bind(project_id).first();
    if (!exists) return { error: 'invalid_project' };
  }
  return { titulo, quando, local, notas, convidados, project_id: project_id as string | null };
}
