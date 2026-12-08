import { chapters, type AnswerValue } from '../../src/briefing/questions';
import { months } from '../../src/briefing/answers';

const ZONE = 'America/Sao_Paulo';

export const dateShort = (iso: string) =>
  new Date(iso).toLocaleDateString('pt-BR', { timeZone: ZONE, day: '2-digit', month: '2-digit', year: 'numeric' });

export const dateLong = (iso: string) =>
  new Date(iso).toLocaleString('pt-BR', { timeZone: ZONE, dateStyle: 'long', timeStyle: 'short' });

/** "há 2 h", "há 3 dias", or the date for anything older than a month */
export function timeAgo(iso: string, now = Date.now()): string {
  const minutes = Math.round((now - new Date(iso).getTime()) / 60_000);
  if (minutes < 1) return 'agora';
  if (minutes < 60) return `há ${minutes} min`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `há ${hours} h`;
  const days = Math.round(hours / 24);
  if (days < 30) return days === 1 ? 'ontem' : `há ${days} dias`;
  return dateShort(iso);
}

const budgetOptions = chapters.flatMap((c) => c.questions).find((q) => q.id === 'orcamento')?.options ?? [];

/** Investment range as a short caption ("70 a 100 mil"), or the amount typed under "Outro" */
export function budgetLabel(orcamento: AnswerValue | null, extra: AnswerValue | null): string {
  if (typeof orcamento !== 'string' || !orcamento) return '—';
  if (orcamento === 'Outro') return String(extra ?? '').trim() || 'Outro valor';
  return budgetOptions.find((o) => o.label === orcamento)?.short ?? orcamento;
}

/** Budget ranges in form order, for the filter */
export const BUDGETS = budgetOptions.map((o) => ({ label: o.label, short: o.short ?? o.label }));

export const startLabel = (inicio: AnswerValue | null) => (typeof inicio === 'number' ? months(inicio) : '—');

export const listLabel = (value: AnswerValue | null) =>
  Array.isArray(value) && value.every((v) => typeof v === 'string') && value.length ? value.join(', ') : '—';

export const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? '';

/** How the home page greets the signed-in account: the first name, or the office's full name */
export const greetingName = (name: string) => (/^nove arquitetura$/i.test(name.trim()) ? 'Nove Arquitetura' : firstName(name));

/**
 * Brazilian phone as it is typed: "(31) 99999-0000", or "(31) 3333-0000" for landlines.
 * Separators only appear once a digit follows them, so backspace never gets stuck on one.
 * Numbers starting with "+" are left alone (foreign numbers have other formats).
 */
export function maskPhone(value: string): string {
  if (value.trimStart().startsWith('+')) return value;
  let d = value.replace(/\D/g, '').replace(/^0+/, '');
  if (d.length > 11 && d.startsWith('55')) d = d.slice(2); // pasted with the country code
  d = d.slice(0, 11);
  if (d.length <= 2) return d && `(${d}`;
  const ddd = `(${d.slice(0, 2)}) `;
  const rest = d.slice(2);
  const head = rest.length === 9 ? 5 : 4; // 9 digits after the area code: mobile
  return rest.length <= head ? ddd + rest : `${ddd}${rest.slice(0, head)}-${rest.slice(head)}`;
}

/** Lowercase without accents, for searching names */
export const searchable = (text: string) =>
  text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
