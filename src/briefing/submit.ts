import type { Answers } from './questions';

// Set in .env.production / .env.local, e.g.
// VITE_BRIEFING_API_URL=https://nove-briefing.<account>.workers.dev
const API_URL = (import.meta.env.VITE_BRIEFING_API_URL as string | undefined)?.replace(/\/$/, '');

/** What the office registered for this personal link */
export interface Invite {
  nome: string;
  /** How to greet the client ("Ana e Pedro"); empty means the first word of `nome` */
  saudacao?: string;
  email: string;
  telefone: string;
  answered: boolean;
  /** Questions the office chose not to ask */
  hidden?: string[];
}

/** The invite behind a personal link, or null when the link is wrong or was deleted */
export async function fetchInvite(token: string): Promise<Invite | null> {
  if (!API_URL) {
    if (import.meta.env.DEV) return { nome: '', email: '', telefone: '', answered: false, hidden: [] };
    throw new Error('VITE_BRIEFING_API_URL is not configured');
  }
  const response = await fetch(`${API_URL}/api/briefing/invite?c=${encodeURIComponent(token)}`);
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`Briefing API answered ${response.status}`);
  return response.json() as Promise<Invite>;
}

export class AlreadyAnsweredError extends Error {}

export async function submitBriefing(answers: Answers, turnstileToken: string | null, invite: string): Promise<void> {
  if (!API_URL) {
    if (import.meta.env.DEV) {
      console.info('[briefing] VITE_BRIEFING_API_URL not set; pretending to send', answers);
      await new Promise((resolve) => setTimeout(resolve, 600));
      return;
    }
    throw new Error('VITE_BRIEFING_API_URL is not configured');
  }

  const response = await fetch(`${API_URL}/api/briefing`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ answers, turnstileToken, invite }),
  });
  if (response.status === 409) throw new AlreadyAnsweredError();
  if (!response.ok) throw new Error(`Briefing API answered ${response.status}: ${await response.text()}`);
}
