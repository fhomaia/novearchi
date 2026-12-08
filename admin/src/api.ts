import type { AnswerValue, Answers } from '../../src/briefing/questions';
import type { FieldValue, FileRef, StageData } from '../../src/projects/stages';

export interface BriefingItem {
  id: string;
  /** Secret part of the personal link; null for briefings received before personal links */
  token: string | null;
  created_at: string;
  sent_at: string | null;
  answered_at: string | null;
  seen_at: string | null;
  nome: string;
  email: string;
  telefone: string;
  email_status: string;
  updated_at: string | null;
  orcamento: AnswerValue | null;
  orcamento_extra: AnswerValue | null;
  inicio: AnswerValue | null;
  estilo: AnswerValue | null;
  /** Question ids the office chose not to ask */
  hidden: string[];
  /** The project it was sent from (Levantamento), if any */
  project_id: string | null;
}

export interface Briefing extends Omit<BriefingItem, 'orcamento' | 'orcamento_extra' | 'inicio' | 'estilo'> {
  answers: Answers | null;
  notes: string;
  /** How the form and the invite greet the client ("Ana e Pedro"); empty means the first name */
  saudacao: string;
}

/** One briefing as the profile charts see it: dates and the answers they count, no contact */
export interface ProfileRow {
  created_at: string;
  sent_at: string | null;
  answered_at: string | null;
  /** Made in the admin area with a personal link (imported ones were not) */
  invited: boolean;
  /** Age of whoever filled the form, as typed */
  idade: string | null;
  answers: Answers | null;
}

export interface BriefingChanges {
  notes?: string;
  sent?: boolean;
  seen?: boolean;
  nome?: string;
  saudacao?: string;
  telefone?: string;
  email?: string;
  /** Only while the briefing is not answered */
  hidden?: string[];
}

type Saved = Pick<
  Briefing,
  'notes' | 'sent_at' | 'seen_at' | 'nome' | 'saudacao' | 'email' | 'telefone' | 'hidden' | 'updated_at'
>;

export interface Project {
  id: string;
  created_at: string;
  updated_at: string | null;
  /** What the office calls the project, e.g. "Apartamento Lourdes" */
  nome: string;
  cliente: string;
  telefone: string;
  email: string;
  endereco: string;
  /** Where the client came from (ORIGINS in src/projects/stages.ts) and who referred them, or what "Outro" was */
  origem: string;
  origem_detalhe: string;
  /** Stage id (see src/projects/stages.ts) and when the project entered it */
  etapa: string;
  etapa_desde: string;
  /** Order inside the stage column, smallest on top */
  posicao: number;
  /** Goes through the optional stages: city approval, construction follow-up */
  aprovacao: boolean;
  obra: boolean;
  dados: StageData;
  notes: string;
}

export type NewProjectData = Pick<
  Project,
  'nome' | 'cliente' | 'telefone' | 'email' | 'endereco' | 'aprovacao' | 'obra' | 'origem' | 'origem_detalhe'
>;

export type ProjectChanges = Partial<
  Pick<
    Project,
    | 'nome' | 'cliente' | 'telefone' | 'email' | 'endereco' | 'etapa' | 'posicao' | 'aprovacao' | 'obra' | 'notes'
    | 'origem' | 'origem_detalhe'
  >
> & {
  /** Replaces the fields of the stages given */
  dados?: Record<string, Record<string, FieldValue>>;
};

export class ApiError extends Error {
  constructor(
    public status: number,
    /** The `error` the API answered with, when it said */
    public code?: string,
  ) {
    super(`API ${status}`);
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api/admin${path}`, {
      ...init,
      headers: init?.body ? { 'Content-Type': 'application/json' } : undefined,
    });
  } catch {
    // An expired Access session answers with a redirect to another site, which fetch reports
    // as a network error: send the person through the login again
    throw new ApiError(401);
  }
  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as { error?: string } | null;
    throw new ApiError(response.status, body?.error);
  }
  return response.json() as Promise<T>;
}

export interface TeamMember {
  email: string;
  /** As Google gave it at their last sign-in; null until they open the admin */
  name: string | null;
}

/** An event made in the calendar, apart from the projects' appointments */
export interface CalendarEvent {
  id: string;
  created_at: string;
  updated_at: string | null;
  created_by: string;
  titulo: string;
  /** 2026-12-10T15:30/17:00, or 2026-12-10 for a whole day */
  quando: string;
  local: string;
  notas: string;
  /** Emails invited, comma-separated */
  convidados: string;
  project_id: string | null;
}

export type EventData = Pick<CalendarEvent, 'titulo' | 'quando' | 'local' | 'notas' | 'convidados' | 'project_id'>;

export const events = {
  list: () => request<{ events: CalendarEvent[] }>('/events').then((r) => r.events),
  create: (data: EventData) =>
    request<{ event: CalendarEvent }>('/events', { method: 'POST', body: JSON.stringify(data) }).then((r) => r.event),
  update: (id: string, data: Partial<EventData>) =>
    request<{ event: CalendarEvent }>(`/events/${id}`, { method: 'PATCH', body: JSON.stringify(data) }).then((r) => r.event),
  remove: (id: string) => request<{ ok: true }>(`/events/${id}`, { method: 'DELETE' }),
};

/** The Google account the calendar is kept in, if any; `configured` false while the Worker has no Google client */
export interface GoogleStatus {
  configured: boolean;
  connected: {
    email: string;
    connected_at: string;
    last_error: string | null;
    last_error_at: string | null;
    /** Allowed to show the account's other calendars */
    can_read: boolean;
  } | null;
  calendar: string;
}

/** One of the Google account's own calendars, and whether the admin shows it */
export interface GoogleCalendarInfo {
  id: string;
  name: string;
  color: string;
  primary: boolean;
  shown: boolean;
}

/** An event of a shown Google calendar: title and time only, read-only */
export interface OuterEvent {
  id: string;
  calendar: string;
  color: string;
  title: string;
  date: string;
  /** Last day of an all-day event spanning days */
  last?: string;
  time?: string;
  end?: string;
  link?: string;
}

export const google = {
  status: () => request<GoogleStatus>('/google'),
  /** A full-page visit: Google asks for the permission and comes back to /calendario */
  connectUrl: '/api/admin/google/connect',
  sync: () => request<{ ok: true }>('/google/sync', { method: 'POST' }),
  calendars: () => request<{ calendars: GoogleCalendarInfo[] }>('/google/calendars').then((r) => r.calendars),
  setShown: (shown: string[]) =>
    request<{ calendars: GoogleCalendarInfo[] }>('/google/calendars', { method: 'PUT', body: JSON.stringify({ shown }) }).then(
      (r) => r.calendars,
    ),
  events: (from: string, to: string) =>
    request<{ events: OuterEvent[] }>(`/google/events?from=${from}&to=${to}`).then((r) => r.events),
  disconnect: () => request<{ ok: true }>('/google', { method: 'DELETE' }),
  /** Invitations sent by hand (saving never emails guests) */
  invites: () => request<{ invites: InviteView[] }>('/google/convites').then((r) => r.invites),
  /** Emails the guests Google's invitation, or its update, for one appointment */
  sendInvite: (owner: string, slot: string, evento = false) =>
    request<{ invites: InviteView[] }>('/google/convites', {
      method: 'POST',
      body: JSON.stringify({ owner, slot, evento }),
    }).then((r) => r.invites),
};

/** An invitation sent to an appointment's guests */
export interface InviteView {
  /** Project id, or the calendar event's id */
  owner: string;
  /** "stage.field" of a project's appointment, or "evento" */
  slot: string;
  sent_at: string;
  guests: string[];
  /** The time or the guests changed after it was sent */
  outdated: boolean;
}

export const api = {
  /** Who is signed in, and the team's emails (fixed order: the calendar's colours by person) */
  me: () => request<{ email: string; name: string | null; team: TeamMember[] }>('/me'),
  /** Keeps the signed-in member's name for the others to see (the calendar's legend) */
  saveName: (name: string) => request<{ ok: true }>('/me/name', { method: 'PUT', body: JSON.stringify({ name }) }),
  briefings: () => request<{ briefings: BriefingItem[] }>('/briefings').then((r) => r.briefings),
  briefing: (id: string) => request<{ briefing: Briefing }>(`/briefings/${id}`).then((r) => r.briefing),
  create: (contact: {
    nome: string;
    saudacao: string;
    telefone: string;
    email: string;
    hidden: string[];
    project_id?: string;
  }) =>
    request<{ id: string; token: string }>('/briefings', { method: 'POST', body: JSON.stringify(contact) }),
  update: (id: string, changes: BriefingChanges) =>
    request<Saved>(`/briefings/${id}`, { method: 'PATCH', body: JSON.stringify(changes) }),
  /** Emails the personal link to the client from the office's address and marks it sent */
  emailInvite: (id: string) =>
    request<{ ok: true; sent_at: string; updated_at: string }>(`/briefings/${id}/email`, { method: 'POST' }),
  profile: () => request<{ rows: ProfileRow[] }>('/profile').then((r) => r.rows),
  remove: (id: string) => request<{ ok: true }>(`/briefings/${id}`, { method: 'DELETE' }),
  projects: () => request<{ projects: Project[] }>('/projects').then((r) => r.projects),
  project: (id: string) => request<{ project: Project }>(`/projects/${id}`).then((r) => r.project),
  createProject: (data: NewProjectData) =>
    request<{ project: Project }>('/projects', { method: 'POST', body: JSON.stringify(data) }).then((r) => r.project),
  updateProject: (id: string, changes: ProjectChanges) =>
    request<{ project: Project }>(`/projects/${id}`, { method: 'PATCH', body: JSON.stringify(changes) }).then(
      (r) => r.project,
    ),
  removeProject: (id: string) => request<{ ok: true }>(`/projects/${id}`, { method: 'DELETE' }),
};

export const pdfUrl = (id: string) => `/api/admin/briefings/${id}/pdf`;

/** Where an attached file of a project opens */
export const projectFileUrl = (projectId: string, fileId: string) => `/api/admin/projects/${projectId}/files/${fileId}`;

/** Sends a file to a file field of a stage; the project comes back with the field filled */
export async function uploadProjectFile(projectId: string, etapa: string, campo: string, file: File): Promise<Project> {
  const query = new URLSearchParams({ etapa, campo });
  let response: Response;
  try {
    response = await fetch(`/api/admin/projects/${projectId}/files?${query}`, {
      method: 'POST',
      headers: { 'Content-Type': file.type || 'application/octet-stream', 'X-File-Name': encodeURIComponent(file.name) },
      body: file,
    });
  } catch {
    throw new ApiError(401);
  }
  if (!response.ok) throw new ApiError(response.status);
  return ((await response.json()) as { project: Project }).project;
}

/** Sends an attached file to the client; for WhatsApp the secret link comes back to put in the message */
/** The parts of the email the office can rewrite; empty ones keep the standard wording */
export interface EmailText {
  subject: string;
  hello: string;
  message: string;
}

export const sendProjectFile = (projectId: string, fileId: string, via: 'email' | 'whatsapp', text?: EmailText) =>
  request<{ project: Project; link: string; to?: string[] }>(`/projects/${projectId}/files/${fileId}/send`, {
    method: 'POST',
    body: JSON.stringify({ via, ...text }),
  });

/** The email as the client would get it, and the standard wording to start from */
export const previewProjectEmail = (projectId: string, fileId: string, text?: Partial<EmailText>) =>
  request<{ to: string; attachment: string; subject: string; html: string; defaults: EmailText }>(
    `/projects/${projectId}/files/${fileId}/send/preview`,
    { method: 'POST', body: JSON.stringify(text ?? {}) },
  );

export const removeProjectFile = (projectId: string, fileId: string) =>
  request<{ project: Project }>(`/projects/${projectId}/files/${fileId}`, { method: 'DELETE' }).then((r) => r.project);

/** Name Google gave the signed-in account, through Cloudflare Access (absent in development) */
export async function accessName(): Promise<string | null> {
  try {
    const response = await fetch('/cdn-cgi/access/get-identity');
    if (!response.ok) return null;
    const identity = (await response.json()) as { name?: string };
    return identity.name?.trim() || null;
  } catch {
    return null;
  }
}

/**
 * Ends the Access session (for every Access app, the only kind of logout Access has) and comes
 * back to our login page instead of Cloudflare's "logged out" page
 */
export const LOGOUT_URL = `/cdn-cgi/access/logout?returnTo=${encodeURIComponent(`${window.location.origin}/login`)}`;

/** A contract out for e-signature (Assinafy): who signs and who already did */
export interface Signature {
  id: string;
  project_id: string;
  file_id: string;
  status: 'pending' | 'signed' | 'rejected' | 'cancelled' | 'expired' | 'failed';
  signers: { id: string; name: string; email: string; cpf: string; url: string | null; signed_at: string | null }[];
  signed_file_id: string | null;
  /** Something happened the office hasn't seen yet */
  unseen: boolean;
  event_at: string | null;
  created_by: string;
  created_at: string;
  updated_at: string;
}

export interface SignerData {
  name: string;
  email: string;
  cpf: string;
}

/** What is left of Assinafy's documents this cycle */
export interface AssinafyQuota {
  left: number;
  limit: number;
  /** YYYY-MM-DD it renews, when known */
  renews: string | null;
  /** Assinafy's count, or the platform's own sends this month */
  source: 'assinafy' | 'platform';
}

/** An earlier contract of a project, kept when a new one replaced it */
export interface ContractVersion {
  id: string;
  project_id: string;
  file: FileRef;
  signed_file: FileRef | null;
  signers: { name: string; email: string; cpf: string; signed: string }[];
  envio: string;
  enviado: string;
  assinado: string;
  archived_at: string;
  archived_by: string;
}

export const signatures = {
  /** Whether Assinafy is set up, each project's latest signature, and the earlier contracts */
  list: () =>
    request<{ configured: boolean; signatures: Signature[]; versions: ContractVersion[] }>('/assinaturas'),
  /** Documents left to send by Assinafy this cycle (null: no limit) */
  quota: () => request<{ quota: AssinafyQuota | null }>('/assinaturas/cota').then((r) => r.quota),
  /** Keeps the current contract among the earlier ones and starts the stage over */
  newContract: (projectId: string) =>
    request<{ project: Project; versions: ContractVersion[] }>(`/assinaturas/${projectId}/novo`, { method: 'POST' }),
  send: (projectId: string, signers: SignerData[], message: string) =>
    request<{ signature: Signature; project: Project }>(`/assinaturas/${projectId}`, {
      method: 'POST',
      body: JSON.stringify({ signers, message }),
    }),
  refresh: (projectId: string) =>
    request<{ signature: Signature; project?: Project }>(`/assinaturas/${projectId}/atualizar`, { method: 'POST' }),
  resend: (projectId: string, signerId: string) =>
    request<{ ok: true }>(`/assinaturas/${projectId}/reenviar/${encodeURIComponent(signerId)}`, { method: 'POST' }),
  cancel: (projectId: string) =>
    request<{ signature: Signature }>(`/assinaturas/${projectId}/cancelar`, { method: 'POST' }),
  seen: (projectId: string) => request<{ ok: true }>(`/assinaturas/${projectId}/visto`, { method: 'POST' }),
};
