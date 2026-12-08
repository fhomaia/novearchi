// Google Calendar: the office connects one Google account once (OAuth), the admin makes a calendar of
// its own in it ("Nove Arquitetura · Projetos") and keeps there one event per appointment of the projects
// (proposal meetings, visits, deliveries; see `agenda` in src/projects/stages.ts).
//
// Scope calendar.app.created: the admin changes only the calendar it made. Scope calendar.readonly
// (optional on Google's page) lets it also show, read-only, the account's other calendars that the
// office picks, so free times are visible before booking.

import { json } from './http';
import { appointmentsOf, parseGuests, splitDateTime, type Appointment, type StageData } from '../../src/projects/stages';

const WRITE_SCOPE = 'https://www.googleapis.com/auth/calendar.app.created';
const READ_SCOPE = 'https://www.googleapis.com/auth/calendar.readonly';
const SCOPES = ['openid', 'email', WRITE_SCOPE, READ_SCOPE];
/** Longest stretch of other calendars' events asked at once: a month grid and a bit */
const MAX_RANGE_DAYS = 45;
const CALENDAR_NAME = 'Nove Arquitetura · Projetos';
const TIME_ZONE = 'America/Sao_Paulo';
const MEETING_MINUTES = 60;
const STATE_MINUTES = 10;

interface Connection {
  email: string;
  refresh_token: string;
  calendar_id: string;
  connected_at: string;
  connected_by: string;
  scopes: string;
  shown_calendars: string;
  last_error: string | null;
  last_error_at: string | null;
}

/** The fields of a project the events are made from */
export interface SyncProject {
  id: string;
  nome: string;
  cliente: string;
  telefone: string;
  endereco: string;
  dados: string | StageData;
  /** The optional stages taken (1/0): those not taken have no appointments */
  aprovacao?: number | boolean;
  obra?: number | boolean;
}

/** An event made in the admin's calendar (table events) */
export interface SyncEvent {
  id: string;
  titulo: string;
  quando: string;
  local: string;
  notas: string;
  convidados: string;
  project_id: string | null;
}

/** Events made in the calendar share google_events with the projects, under this prefix */
const EVENT_OWNER = 'evento:';

/** Google's addresses; locally they can point at a fake server for tests */
function urls(env: Env) {
  const fake = env.DEV_ADMIN_EMAIL ? (env as { GOOGLE_FAKE_URL?: string }).GOOGLE_FAKE_URL : undefined;
  return {
    auth: fake ? `${fake}/o/oauth2/v2/auth` : 'https://accounts.google.com/o/oauth2/v2/auth',
    token: fake ? `${fake}/token` : 'https://oauth2.googleapis.com/token',
    revoke: fake ? `${fake}/revoke` : 'https://oauth2.googleapis.com/revoke',
    api: fake ? `${fake}/calendar/v3` : 'https://www.googleapis.com/calendar/v3',
  };
}

const configured = (env: Env) => !!env.GOOGLE_CLIENT_ID && !!env.GOOGLE_CLIENT_SECRET;

/** Where the admin app lives: Google sends the browser back there */
const adminBase = (env: Env) => (env.DEV_ADMIN_EMAIL ? 'http://localhost:5174' : `https://${env.ADMIN_HOST}`);
const redirectUri = (env: Env) => `${adminBase(env)}/api/admin/google/callback`;

/**
 * GET    /google           whether Google is set up and connected, and to which account
 * GET    /google/connect   sends the browser to Google to allow the access
 * GET    /google/callback  Google comes back here; stores the access, makes the calendar, sends everything
 * POST   /google/sync      sends every appointment again (after a failure, or to tidy up)
 * DELETE /google           forgets the access (the calendar stays in Google)
 */
export async function handleGoogle(request: Request, env: Env, path: string, by: string): Promise<Response> {
  if (path === '' && request.method === 'GET') {
    const row = await connection(env);
    return json({
      configured: configured(env),
      connected: row
        ? {
            email: row.email,
            connected_at: row.connected_at,
            last_error: row.last_error,
            last_error_at: row.last_error_at,
            // Allowed to show the account's other calendars (older connections must connect again)
            can_read: canRead(row),
          }
        : null,
      calendar: CALENDAR_NAME,
    });
  }
  // Invitations sent by hand, and sending one: {owner: project or calendar event id, slot, evento?}
  if (path === '/convites' && request.method === 'GET') {
    return json({ invites: configured(env) ? await inviteViews(env) : [] });
  }
  if (!configured(env)) return json({ error: 'google_not_configured' }, 400);

  if (path === '/convites' && request.method === 'POST') {
    const body = (await request.json().catch(() => null)) as { owner?: unknown; slot?: unknown; evento?: unknown } | null;
    const id = typeof body?.owner === 'string' && /^[0-9a-f-]{36}$/.test(body.owner) ? body.owner : null;
    const slot = typeof body?.slot === 'string' && /^[a-z_]+(\.[a-z_]+)?$/.test(body.slot) ? body.slot : null;
    if (!id || !slot) return json({ error: 'invalid' }, 400);
    return sendInvite(env, body?.evento ? `${EVENT_OWNER}${id}` : id, slot, by);
  }

  if (path === '/connect' && request.method === 'GET') {
    const query = new URLSearchParams({
      client_id: env.GOOGLE_CLIENT_ID,
      redirect_uri: redirectUri(env),
      response_type: 'code',
      scope: SCOPES.join(' '),
      // A refresh token, so the Worker can act later without anyone signed in
      access_type: 'offline',
      prompt: 'consent',
      include_granted_scopes: 'true',
      state: await makeState(env, by),
    });
    return redirect(`${urls(env).auth}?${query}`);
  }

  if (path === '/callback' && request.method === 'GET') {
    const url = new URL(request.url);
    const back = (result: string) => redirect(`/calendario?google=${result}`);
    if (url.searchParams.get('error')) return back('cancelado');
    if (!(await checkState(env, url.searchParams.get('state'), by))) return back('expirado');
    const code = url.searchParams.get('code');
    if (!code) return back('erro');
    try {
      const tokens = await tokenRequest(env, {
        code,
        redirect_uri: redirectUri(env),
        grant_type: 'authorization_code',
      });
      const granted = tokens.scope?.split(' ') ?? [];
      if (!tokens.refresh_token || !granted.includes(WRITE_SCOPE)) return back('permissao');
      const email = emailOf(tokens.id_token) ?? '';
      const previous = await connection(env);
      // Same account as before: keep its calendar (if it still exists); otherwise make a new one
      let calendarId =
        previous && previous.email === email && (await calendarExists(env, tokens.access_token, previous.calendar_id))
          ? previous.calendar_id
          : null;
      calendarId ??= await createCalendar(env, tokens.access_token);
      if (calendarId !== previous?.calendar_id) await env.DB.prepare('DELETE FROM google_events').run();
      // Calendars shown: the same as before for the same account, else the account's main one
      let shown: string[] = previous && previous.email === email ? parseIds(previous.shown_calendars) : [];
      if (!shown.length && granted.includes(READ_SCOPE)) {
        const list = await calendarList(env, tokens.access_token).catch(() => []);
        shown = list.filter((c) => c.primary).map((c) => c.id);
      }
      await env.DB.prepare(
        `INSERT OR REPLACE INTO google_calendar
         (id, email, refresh_token, calendar_id, connected_at, connected_by, scopes, shown_calendars)
         VALUES (1, ?1, ?2, ?3, ?4, ?5, ?6, ?7)`,
      )
        .bind(
          email, await seal(env, tokens.refresh_token), calendarId, new Date().toISOString(), by,
          granted.join(' '), JSON.stringify(shown),
        )
        .run();
      console.log('google connected', { email, by });
      await syncAll(env);
      return back('conectado');
    } catch (error) {
      console.error('google connect failed', String(error));
      return back('erro');
    }
  }

  // The account's other calendars, read-only, and which of them the admin shows
  if (path === '/calendars' && (request.method === 'GET' || request.method === 'PUT')) {
    const row = await connection(env);
    if (!row || !canRead(row)) return json({ error: 'no_read_access' }, 400);
    try {
      const list = (await calendarList(env, await accessToken(env, row))).filter((c) => c.id !== row.calendar_id);
      if (request.method === 'PUT') {
        const body = (await request.json().catch(() => null)) as { shown?: unknown } | null;
        if (!Array.isArray(body?.shown)) return json({ error: 'invalid_json' }, 400);
        const ids = new Set(list.map((c) => c.id));
        const shown = body.shown.filter((id): id is string => typeof id === 'string' && ids.has(id));
        await env.DB.prepare('UPDATE google_calendar SET shown_calendars = ?1 WHERE id = 1').bind(JSON.stringify(shown)).run();
        row.shown_calendars = JSON.stringify(shown);
      }
      const shown = parseIds(row.shown_calendars);
      return json({ calendars: list.map((c) => ({ ...c, shown: shown.includes(c.id) })) });
    } catch (error) {
      console.error('google calendars failed', String(error));
      return json({ error: 'google_failed' }, 502);
    }
  }

  // GET /google/events?from=YYYY-MM-DD&to=YYYY-MM-DD  events of the shown calendars in that stretch
  if (path === '/events' && request.method === 'GET') {
    const row = await connection(env);
    if (!row || !canRead(row)) return json({ events: [] });
    const url = new URL(request.url);
    const from = url.searchParams.get('from') ?? '';
    const to = url.searchParams.get('to') ?? '';
    const days = (Date.parse(to) - Date.parse(from)) / 86_400_000;
    if (!DATE_RE.test(from) || !DATE_RE.test(to) || !(days >= 0 && days <= MAX_RANGE_DAYS)) {
      return json({ error: 'invalid_range' }, 400);
    }
    const shown = parseIds(row.shown_calendars);
    if (!shown.length) return json({ events: [] });
    try {
      const token = await accessToken(env, row);
      const list = await calendarList(env, token);
      const lists = await Promise.all(
        list.filter((c) => shown.includes(c.id)).map((c) => eventsOf(env, token, c, from, to)),
      );
      return json({ events: lists.flat() });
    } catch (error) {
      console.error('google events failed', String(error));
      return json({ error: 'google_failed' }, 502);
    }
  }

  if (path === '/sync' && request.method === 'POST') {
    if (!(await connection(env))) return json({ error: 'not_connected' }, 400);
    const ok = await syncAll(env);
    return ok ? json({ ok: true }) : json({ error: 'sync_failed' }, 502);
  }

  if (path === '' && request.method === 'DELETE') {
    const row = await connection(env);
    if (row) {
      // Tells Google to drop the access too; failing that, forgetting it here is enough
      const token = await open(env, row.refresh_token).catch(() => null);
      if (token) await fetch(`${urls(env).revoke}?token=${encodeURIComponent(token)}`, { method: 'POST' }).catch(() => {});
      await env.DB.batch([
        env.DB.prepare('DELETE FROM google_calendar'),
        env.DB.prepare('DELETE FROM google_events'),
      ]);
      console.log('google disconnected', { email: row.email, by });
    }
    return json({ ok: true });
  }

  return json({ error: 'not_found' }, 404);
}

/**
 * Brings a project's events in Google in line with its appointments: new ones made, changed ones
 * updated, gone ones deleted. `project` null means the project was deleted. Never throws: a failure is
 * recorded (shown in the admin) and the next change or "Sincronizar agora" tries again.
 */
export async function syncProject(env: Env, projectId: string, project: SyncProject | null): Promise<void> {
  await guarded(env, projectId, (row) => syncOne(env, row, projectId, project, null));
}

/** The same for an event made in the calendar; `event` null means it was deleted */
export async function syncEvent(env: Env, eventId: string, event: SyncEvent | null): Promise<void> {
  await guarded(env, eventId, (row) =>
    syncOwner(env, row, `${EVENT_OWNER}${eventId}`, event ? wantedOfEvent(env, event) : new Map(), null),
  );
}

async function guarded(env: Env, id: string, work: (row: Connection) => Promise<void>): Promise<void> {
  if (!configured(env)) return;
  const row = await connection(env);
  if (!row) return;
  try {
    await work(row);
    if (row.last_error) await setError(env, null);
  } catch (error) {
    console.error('google sync failed', { id, error: String(error) });
    await setError(env, String(error));
  }
}

async function syncAll(env: Env): Promise<boolean> {
  const row = await connection(env);
  if (!row) return false;
  try {
    const { results } = await env.DB.prepare(
      'SELECT id, nome, cliente, telefone, endereco, dados, aprovacao, obra FROM projects',
    ).all<SyncProject>();
    const token = await accessToken(env, row);
    const ids = new Set(results.map((p) => p.id));
    for (const project of results) await syncOne(env, row, project.id, project, token);
    const { results: made } = await env.DB.prepare(
      'SELECT id, titulo, quando, local, notas, convidados, project_id FROM events',
    ).all<SyncEvent>();
    for (const event of made) {
      ids.add(`${EVENT_OWNER}${event.id}`);
      await syncOwner(env, row, `${EVENT_OWNER}${event.id}`, wantedOfEvent(env, event), token);
    }
    // Events of projects (or calendar events) that no longer exist
    const { results: orphans } = await env.DB.prepare('SELECT DISTINCT project_id FROM google_events').all<{
      project_id: string;
    }>();
    for (const { project_id } of orphans) {
      if (!ids.has(project_id)) await syncOwner(env, row, project_id, new Map(), token);
    }
    await setError(env, null);
    return true;
  } catch (error) {
    console.error('google sync all failed', String(error));
    await setError(env, String(error));
    return false;
  }
}

/** The events an owner (a project, or a calendar event) wants in Google, each with its guests: by slot */
type Wanted = Map<string, GoogleEvent>;

/** What guests were told: the time and the guests of the event as invited */
type Snapshot = Pick<GoogleEvent, 'start' | 'end'> & { attendees: { email: string }[] };

const snapshotOf = (body: GoogleEvent): Snapshot => ({ start: body.start, end: body.end, attendees: body.attendees ?? [] });

function wantedOfProject(env: Env, project: SyncProject | null): Wanted {
  const wanted: Wanted = new Map();
  if (!project) return wanted;
  const dados = typeof project.dados === 'string' ? (JSON.parse(project.dados || '{}') as StageData) : project.dados;
  for (const a of appointmentsOf({ id: project.id, nome: project.nome, dados, aprovacao: project.aprovacao, obra: project.obra })) {
    wanted.set(`${a.stage}.${a.field}`, eventOf(env, project, a));
  }
  return wanted;
}

async function syncOne(env: Env, row: Connection, projectId: string, project: SyncProject | null, token: string | null) {
  await syncOwner(env, row, projectId, wantedOfProject(env, project), token);
}

function wantedOfEvent(env: Env, event: SyncEvent): Wanted {
  const { date, time, end } = splitDateTime(event.quando);
  const link = `${adminLink(env)}/calendario?evento=${event.id}`;
  const body: GoogleEvent = {
    summary: event.titulo,
    description: [event.notas, `No admin: ${link}`].filter(Boolean).join('\n\n'),
    ...(event.local ? { location: event.local } : {}),
    ...when(date, time, end),
    ...attendees(parseGuests(event.convidados)),
    source: { title: 'Nove Arquitetura · admin', url: link },
  };
  return new Map([['evento', body]]);
}

/** What an owner wants in Google, read again from the database (null: the owner is gone) */
async function wantedOf(env: Env, owner: string): Promise<Wanted | null> {
  if (owner.startsWith(EVENT_OWNER)) {
    const event = await env.DB.prepare('SELECT id, titulo, quando, local, notas, convidados, project_id FROM events WHERE id = ?1')
      .bind(owner.slice(EVENT_OWNER.length))
      .first<SyncEvent>();
    return event ? wantedOfEvent(env, event) : null;
  }
  const project = await env.DB.prepare('SELECT id, nome, cliente, telefone, endereco, dados, aprovacao, obra FROM projects WHERE id = ?1')
    .bind(owner)
    .first<SyncProject>();
  return project ? wantedOfProject(env, project) : null;
}

/**
 * The invitations an owner sent, by slot. Events put in Google before invitations were sent by hand
 * already have their guests: those count as invited as they are (their stored body says so).
 */
async function invitesOf(env: Env, owner: string, stored: { slot: string; hash: string }[]): Promise<Map<string, Snapshot>> {
  const { results } = await env.DB.prepare('SELECT slot, snapshot FROM invites WHERE owner = ?1')
    .bind(owner)
    .all<{ slot: string; snapshot: string }>();
  const invites = new Map(results.map((r) => [r.slot, JSON.parse(r.snapshot) as Snapshot]));
  for (const s of stored) {
    if (invites.has(s.slot)) continue;
    let body: GoogleEvent | null = null;
    try {
      body = JSON.parse(s.hash) as GoogleEvent;
    } catch {
      continue;
    }
    if (!body.attendees?.length) continue;
    const snapshot = snapshotOf(body);
    invites.set(s.slot, snapshot);
    await env.DB.prepare('INSERT OR IGNORE INTO invites (owner, slot, snapshot, sent_at, sent_by) VALUES (?1, ?2, ?3, ?4, ?5)')
      .bind(owner, s.slot, JSON.stringify(snapshot), new Date().toISOString(), '')
      .run();
  }
  return invites;
}

/**
 * Brings the Google events of one owner (a project, or a calendar event) in line with `wanted`.
 * Nobody is emailed but for the slots in `notify` (an invitation sent by hand) and the cancellation of
 * an invited event: an event not invited goes without guests, an invited one keeps the time and guests
 * of its invitation (what they were told) until the next one is sent.
 */
async function syncOwner(env: Env, row: Connection, owner: string, full: Wanted, token: string | null, notify = new Set<string>()) {
  const { results: stored } = await env.DB.prepare('SELECT slot, event_id, hash FROM google_events WHERE project_id = ?1')
    .bind(owner)
    .all<{ slot: string; event_id: string; hash: string }>();
  const invites = await invitesOf(env, owner, stored);
  const wanted = new Map<string, { body: GoogleEvent; hash: string }>();
  for (const [slot, body] of full) {
    const invite = invites.get(slot);
    const { attendees: _guests, ...rest } = body;
    const sent: GoogleEvent = invite ? { ...rest, ...invite } : rest;
    wanted.set(slot, { body: sent, hash: JSON.stringify(sent) });
  }
  // Invitations of appointments that are gone
  for (const slot of invites.keys()) {
    if (!full.has(slot) && !stored.some((s) => s.slot === slot)) {
      await env.DB.prepare('DELETE FROM invites WHERE owner = ?1 AND slot = ?2').bind(owner, slot).run();
    }
  }
  const known = new Map(stored.map((s) => [s.slot, s]));
  const stale = stored.filter((s) => !wanted.has(s.slot));
  const changed = [...wanted].filter(([slot, w]) => notify.has(slot) || known.get(slot)?.hash !== w.hash);
  // Nothing to tell Google: no token asked for
  if (!stale.length && !changed.length) return;

  token ??= await accessToken(env, row);
  const events = `${urls(env).api}/calendars/${encodeURIComponent(row.calendar_id)}/events`;
  const quiet = '?sendUpdates=none';
  const loud = '?sendUpdates=all';

  for (const s of stale) {
    // Invited guests are told it was cancelled
    const mode = invites.get(s.slot)?.attendees.length ? loud : quiet;
    const res = await google(token, `${events}/${encodeURIComponent(s.event_id)}${mode}`, 'DELETE');
    // Already gone in Google (deleted there by hand): fine
    if (!res.ok && res.status !== 404 && res.status !== 410) throw new Error(`delete ${res.status}`);
    await env.DB.prepare('DELETE FROM google_events WHERE project_id = ?1 AND slot = ?2').bind(owner, s.slot).run();
    await env.DB.prepare('DELETE FROM invites WHERE owner = ?1 AND slot = ?2').bind(owner, s.slot).run();
  }

  for (const [slot, w] of changed) {
    const mode = notify.has(slot) ? loud : quiet;
    const existing = known.get(slot);
    let res = existing ? await google(token, `${events}/${encodeURIComponent(existing.event_id)}${mode}`, 'PUT', w.body) : null;
    // New, or deleted in Google by hand: made again
    if (!res || res.status === 404 || res.status === 410) res = await google(token, `${events}${mode}`, 'POST', w.body);
    if (!res.ok) throw new Error(`event ${res.status}: ${(await res.text()).slice(0, 200)}`);
    const { id } = (await res.json()) as { id: string };
    await env.DB.prepare(
      `INSERT INTO google_events (project_id, slot, event_id, hash) VALUES (?1, ?2, ?3, ?4)
       ON CONFLICT (project_id, slot) DO UPDATE SET event_id = ?3, hash = ?4`,
    )
      .bind(owner, slot, id, w.hash)
      .run();
  }
}

/** An invitation as the admin shows it */
export interface InviteView {
  /** Project id, or the calendar event's id */
  owner: string;
  /** stage.field of a project's appointment, or "evento" */
  slot: string;
  sent_at: string;
  /** Who was invited */
  guests: string[];
  /** The time or the guests changed after it was sent: an update is due */
  outdated: boolean;
}

/** Every invitation sent, and whether it still says what the appointment says */
async function inviteViews(env: Env): Promise<InviteView[]> {
  const { results } = await env.DB.prepare('SELECT owner, slot, snapshot, sent_at FROM invites').all<{
    owner: string;
    slot: string;
    snapshot: string;
    sent_at: string;
  }>();
  const cache = new Map<string, Wanted | null>();
  const views: InviteView[] = [];
  for (const r of results) {
    if (!cache.has(r.owner)) cache.set(r.owner, await wantedOf(env, r.owner));
    const body = cache.get(r.owner)?.get(r.slot);
    if (!body) continue;
    const snapshot = JSON.parse(r.snapshot) as Snapshot;
    views.push({
      owner: r.owner.startsWith(EVENT_OWNER) ? r.owner.slice(EVENT_OWNER.length) : r.owner,
      slot: r.slot,
      sent_at: r.sent_at,
      guests: snapshot.attendees.map((a) => a.email),
      outdated: JSON.stringify(snapshotOf(body)) !== JSON.stringify(snapshot),
    });
  }
  return views;
}

/**
 * Sends Google's invitation (or its update) for one appointment: its guests are emailed, and the event
 * takes the appointment's time and guests as they are now
 */
async function sendInvite(env: Env, owner: string, slot: string, by: string): Promise<Response> {
  const row = await connection(env);
  if (!row) return json({ error: 'google_not_connected' }, 409);
  const wanted = await wantedOf(env, owner);
  const body = wanted?.get(slot);
  if (!wanted || !body) return json({ error: 'not_found' }, 404);
  const had = await env.DB.prepare('SELECT 1 FROM invites WHERE owner = ?1 AND slot = ?2').bind(owner, slot).first();
  if (!body.attendees?.length && !had) return json({ error: 'no_guests' }, 400);
  await env.DB.prepare(
    `INSERT INTO invites (owner, slot, snapshot, sent_at, sent_by) VALUES (?1, ?2, ?3, ?4, ?5)
     ON CONFLICT (owner, slot) DO UPDATE SET snapshot = ?3, sent_at = ?4, sent_by = ?5`,
  )
    .bind(owner, slot, JSON.stringify(snapshotOf(body)), new Date().toISOString(), by)
    .run();
  try {
    await syncOwner(env, row, owner, wanted, null, new Set([slot]));
    if (row.last_error) await setError(env, null);
  } catch (error) {
    console.error('google invite failed', { owner, slot, error: String(error) });
    await setError(env, String(error));
    return json({ error: 'google_failed' }, 502);
  }
  console.log('google invite sent', { owner, slot, by });
  return json({ invites: await inviteViews(env) });
}

interface GoogleEvent {
  summary: string;
  description: string;
  location?: string;
  start: { date: string } | { dateTime: string; timeZone: string };
  end: { date: string } | { dateTime: string; timeZone: string };
  source: { title: string; url: string };
  attendees?: { email: string }[];
}

const attendees = (emails: string[]) => (emails.length ? { attendees: emails.map((email) => ({ email })) } : {});

function eventOf(env: Env, project: SyncProject, a: Appointment): GoogleEvent {
  const link = `${adminLink(env)}/projetos?projeto=${project.id}`;
  const description = [
    project.cliente && `Cliente: ${project.cliente}`,
    project.telefone && `Telefone: ${project.telefone}`,
    `Projeto no admin: ${link}`,
  ]
    .filter(Boolean)
    .join('\n');
  return {
    summary: `${a.title} · ${project.nome}`,
    description,
    ...(project.endereco ? { location: project.endereco } : {}),
    ...when(a.date, a.time, a.end),
    ...attendees(a.guests ?? []),
    source: { title: 'Nove Arquitetura · admin', url: link },
  };
}

const adminLink = (env: Env) => (env.DEV_ADMIN_EMAIL ? 'http://localhost:5174' : `https://${env.ADMIN_HOST}`);

/** Start and end as Google wants them: a timed one in Brasília (an hour when no end), or a whole day */
function when(date: string, time?: string, end?: string): Pick<GoogleEvent, 'start' | 'end'> {
  return time
    ? {
        start: { dateTime: `${date}T${time}:00`, timeZone: TIME_ZONE },
        end: { dateTime: end ? `${date}T${end}:00` : addMinutes(date, time, MEETING_MINUTES), timeZone: TIME_ZONE },
      }
    : { start: { date }, end: { date: addMinutes(date, '00:00', 24 * 60).slice(0, 10) } };
}

/** Wall-clock arithmetic on a local date and time, as YYYY-MM-DDTHH:MM:SS */
function addMinutes(date: string, time: string, minutes: number): string {
  const [y, m, d] = date.split('-').map(Number);
  const [h, min] = time.split(':').map(Number);
  return new Date(Date.UTC(y, m - 1, d, h, min + minutes)).toISOString().slice(0, 19);
}

const google = (token: string, url: string, method: string, body?: unknown) =>
  fetch(url, {
    method,
    headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const canRead = (row: Connection) => row.scopes.split(' ').includes(READ_SCOPE);

function parseIds(text: string): string[] {
  try {
    const ids = JSON.parse(text) as unknown;
    return Array.isArray(ids) ? ids.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

interface CalendarInfo {
  id: string;
  name: string;
  color: string;
  primary: boolean;
}

async function calendarList(env: Env, token: string): Promise<CalendarInfo[]> {
  const res = await google(token, `${urls(env).api}/users/me/calendarList?maxResults=100`, 'GET');
  if (!res.ok) throw new Error(`calendarList ${res.status}`);
  const { items = [] } = (await res.json()) as {
    items?: { id: string; summary?: string; summaryOverride?: string; backgroundColor?: string; primary?: boolean }[];
  };
  return items.map((c) => ({
    id: c.id,
    name: c.summaryOverride ?? c.summary ?? c.id,
    color: /^#[0-9a-f]{6}$/i.test(c.backgroundColor ?? '') ? c.backgroundColor! : '#8a8f98',
    primary: !!c.primary,
  }));
}

/** An event of another calendar, as the admin shows it: title and time only */
interface OuterEvent {
  id: string;
  calendar: string;
  color: string;
  title: string;
  /** YYYY-MM-DD; for all-day ones spanning days, the first and the last day */
  date: string;
  last?: string;
  /** HH:MM-HH:MM in Brasília, absent for all-day ones */
  time?: string;
  end?: string;
  link?: string;
}

async function eventsOf(env: Env, token: string, cal: CalendarInfo, from: string, to: string): Promise<OuterEvent[]> {
  const query = new URLSearchParams({
    timeMin: `${from}T00:00:00-03:00`,
    timeMax: `${addMinutes(to, '00:00', 24 * 60)}-03:00`,
    singleEvents: 'true',
    orderBy: 'startTime',
    maxResults: '250',
    timeZone: TIME_ZONE,
    fields: 'items(id,summary,status,start,end,htmlLink,transparency)',
  });
  const res = await google(token, `${urls(env).api}/calendars/${encodeURIComponent(cal.id)}/events?${query}`, 'GET');
  if (!res.ok) throw new Error(`events ${res.status}`);
  type Time = { date?: string; dateTime?: string };
  const { items = [] } = (await res.json()) as {
    items?: { id: string; summary?: string; status?: string; start?: Time; end?: Time; htmlLink?: string }[];
  };
  return items
    .filter((e) => e.status !== 'cancelled' && e.start)
    .map((e) => {
      const base = { id: `${cal.id}/${e.id}`, calendar: cal.name, color: cal.color, title: e.summary || '(sem título)', link: e.htmlLink };
      if (e.start!.date) {
        // All-day: Google's end date is the day after
        const last = e.end?.date ? addMinutes(e.end.date, '00:00', -24 * 60).slice(0, 10) : e.start!.date;
        return { ...base, date: e.start!.date, ...(last > e.start!.date ? { last } : {}) };
      }
      // With timeZone set, Google writes the times in Brasília: 2026-12-10T15:30:00-03:00
      const start = e.start!.dateTime ?? '';
      return { ...base, date: start.slice(0, 10), time: start.slice(11, 16), ...(e.end?.dateTime ? { end: e.end.dateTime.slice(11, 16) } : {}) };
    });
}

async function createCalendar(env: Env, token: string): Promise<string> {
  const res = await google(token, `${urls(env).api}/calendars`, 'POST', { summary: CALENDAR_NAME, timeZone: TIME_ZONE });
  if (!res.ok) throw new Error(`calendar ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return ((await res.json()) as { id: string }).id;
}

async function calendarExists(env: Env, token: string, id: string): Promise<boolean> {
  const res = await google(token, `${urls(env).api}/calendars/${encodeURIComponent(id)}`, 'GET');
  return res.ok;
}

interface Tokens {
  access_token: string;
  refresh_token?: string;
  id_token?: string;
  scope?: string;
}

async function tokenRequest(env: Env, params: Record<string, string>): Promise<Tokens> {
  const res = await fetch(urls(env).token, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: env.GOOGLE_CLIENT_ID, client_secret: env.GOOGLE_CLIENT_SECRET, ...params }),
  });
  if (!res.ok) throw new Error(`token ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return (await res.json()) as Tokens;
}

async function accessToken(env: Env, row: Connection): Promise<string> {
  const tokens = await tokenRequest(env, { refresh_token: await open(env, row.refresh_token), grant_type: 'refresh_token' });
  return tokens.access_token;
}

/** The account's email, from the id token Google just handed over directly (no need to check its signature) */
function emailOf(idToken: string | undefined): string | null {
  try {
    const payload = idToken?.split('.')[1];
    if (!payload) return null;
    const text = atob(payload.replace(/-/g, '+').replace(/_/g, '/'));
    const email = (JSON.parse(text) as { email?: unknown }).email;
    return typeof email === 'string' ? email : null;
  } catch {
    return null;
  }
}

const connection = (env: Env) => env.DB.prepare('SELECT * FROM google_calendar WHERE id = 1').first<Connection>();

const setError = (env: Env, error: string | null) =>
  env.DB.prepare('UPDATE google_calendar SET last_error = ?1, last_error_at = ?2 WHERE id = 1')
    .bind(error?.slice(0, 500) ?? null, error ? new Date().toISOString() : null)
    .run();

const redirect = (location: string) =>
  new Response(null, { status: 302, headers: { Location: location, 'Cache-Control': 'no-store' } });

// --- OAuth state: signed, short-lived, tied to who asked, so no one else's Google comes back as ours

const encoder = new TextEncoder();
const b64url = (bytes: ArrayBuffer | Uint8Array) =>
  btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromB64url = (text: string) =>
  Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

async function hmacKey(env: Env) {
  return crypto.subtle.importKey('raw', encoder.encode(`state:${env.GOOGLE_CLIENT_SECRET}`), { name: 'HMAC', hash: 'SHA-256' }, false, [
    'sign',
    'verify',
  ]);
}

async function makeState(env: Env, by: string): Promise<string> {
  const payload = `${Date.now()}.${b64url(crypto.getRandomValues(new Uint8Array(12)))}`;
  const sig = await crypto.subtle.sign('HMAC', await hmacKey(env), encoder.encode(`${payload}|${by}`));
  return `${payload}.${b64url(sig)}`;
}

async function checkState(env: Env, state: string | null, by: string): Promise<boolean> {
  const parts = state?.split('.') ?? [];
  if (parts.length !== 3) return false;
  const [time, nonce, sig] = parts;
  if (!(Date.now() - Number(time) < STATE_MINUTES * 60_000)) return false;
  try {
    return await crypto.subtle.verify('HMAC', await hmacKey(env), fromB64url(sig), encoder.encode(`${time}.${nonce}|${by}`));
  } catch {
    return false;
  }
}

// --- The stored refresh token, encrypted with a key from the client secret

async function aesKey(env: Env) {
  const raw = await crypto.subtle.digest('SHA-256', encoder.encode(`token:${env.GOOGLE_CLIENT_SECRET}`));
  return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
}

async function seal(env: Env, text: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await aesKey(env), encoder.encode(text));
  return `${b64url(iv)}.${b64url(data)}`;
}

async function open(env: Env, sealed: string): Promise<string> {
  const [iv, data] = sealed.split('.');
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64url(iv) }, await aesKey(env), fromB64url(data));
  return new TextDecoder().decode(plain);
}
