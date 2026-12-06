import type { BriefingItem } from './api';
import { whatsappLink } from '../../src/briefing/contact';

// Where a briefing stands: the office made the personal link, sent it, and the client answered
export type Status = 'criado' | 'enviado' | 'respondido';

export const STATUSES: { id: Status; label: string }[] = [
  { id: 'criado', label: 'Link não enviado' },
  { id: 'enviado', label: 'Aguardando resposta' },
  { id: 'respondido', label: 'Respondido' },
];

export const statusOf = (b: Pick<BriefingItem, 'sent_at' | 'answered_at'>): Status =>
  b.answered_at ? 'respondido' : b.sent_at ? 'enviado' : 'criado';

export const statusLabel = (s: Status) => STATUSES.find((x) => x.id === s)!.label;

/** Answered and not opened yet in the admin area */
export const isUnread = (b: Pick<BriefingItem, 'answered_at' | 'seen_at'>) => !!b.answered_at && !b.seen_at;

// The form lives on the public site; in development, on the site's own dev server
const FORM_URL = import.meta.env.DEV ? 'http://localhost:5173/briefing' : 'https://www.9arquitetura.com.br/briefing';

export const inviteLink = (token: string) => `${FORM_URL}?c=${token}`;

/** The text sent with the link; `minutes` is the estimate for the questions this client gets */
export const inviteMessage = (nome: string, token: string, minutes = 15) => {
  const first = nome.trim().split(/\s+/)[0];
  return (
    `Olá${first ? `, ${first}` : ''}! Aqui é da Nove Arquitetura. Para começarmos o seu projeto, preparamos um ` +
    `briefing rapidinho sobre como você vive e o que sonha para o espaço. Leva uns ${minutes} minutos e as respostas ` +
    `ficam salvas se precisar parar no meio:\n${inviteLink(token)}`
  );
};

/** WhatsApp chat with the message typed in, or null when the phone doesn't look like one */
export const whatsappInvite = (telefone: string, message: string) => {
  const wa = whatsappLink(telefone);
  return wa && `${wa}?text=${encodeURIComponent(message)}`;
};

export const emailInvite = (email: string, message: string) =>
  `mailto:${email}?subject=${encodeURIComponent('Briefing do seu projeto · Nove Arquitetura')}&body=${encodeURIComponent(message)}`;
