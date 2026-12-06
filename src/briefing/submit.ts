import type { Answers } from './questions';

// Set in .env.local / the deploy environment once the worker exists, e.g.
// VITE_BRIEFING_API_URL=https://nove-briefing.<account>.workers.dev
const API_URL = import.meta.env.VITE_BRIEFING_API_URL as string | undefined;

export async function submitBriefing(answers: Answers): Promise<void> {
  if (!API_URL) {
    if (import.meta.env.DEV) {
      console.info('[briefing] VITE_BRIEFING_API_URL not set; pretending to send', answers);
      await new Promise((resolve) => setTimeout(resolve, 600));
      return;
    }
    throw new Error('VITE_BRIEFING_API_URL is not configured');
  }

  const response = await fetch(`${API_URL.replace(/\/$/, '')}/api/briefing`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ answers }),
  });
  if (!response.ok) throw new Error(`Briefing API answered ${response.status}`);
}
