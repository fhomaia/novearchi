import type { AnswerValue, Answers } from '../../src/briefing/questions';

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
}

export interface Briefing extends Omit<BriefingItem, 'orcamento' | 'orcamento_extra' | 'inicio' | 'estilo'> {
  answers: Answers | null;
  notes: string;
}

export interface BriefingChanges {
  notes?: string;
  sent?: boolean;
  seen?: boolean;
  nome?: string;
  telefone?: string;
  email?: string;
}

type Saved = Pick<Briefing, 'notes' | 'sent_at' | 'seen_at' | 'nome' | 'email' | 'telefone' | 'updated_at'>;

export class ApiError extends Error {
  constructor(public status: number) {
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
  if (!response.ok) throw new ApiError(response.status);
  return response.json() as Promise<T>;
}

export const api = {
  me: () => request<{ email: string; name: string | null }>('/me'),
  briefings: () => request<{ briefings: BriefingItem[] }>('/briefings').then((r) => r.briefings),
  briefing: (id: string) => request<{ briefing: Briefing }>(`/briefings/${id}`).then((r) => r.briefing),
  create: (contact: { nome: string; telefone: string; email: string }) =>
    request<{ id: string }>('/briefings', { method: 'POST', body: JSON.stringify(contact) }),
  update: (id: string, changes: BriefingChanges) =>
    request<Saved>(`/briefings/${id}`, { method: 'PATCH', body: JSON.stringify(changes) }),
  remove: (id: string) => request<{ ok: true }>(`/briefings/${id}`, { method: 'DELETE' }),
};

export const pdfUrl = (id: string) => `/api/admin/briefings/${id}/pdf`;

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

export const LOGOUT_URL = '/cdn-cgi/access/logout';
