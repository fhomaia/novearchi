// The contract stage's helpers: who signs (rows as typed), what was agreed (dates, optional stages)
import type { Project } from './api';
import { MAX_SIGNERS, MIN_SIGNERS, STAGES, cleanCpf, parseGuests } from '../../src/projects/stages';

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const when = (iso: string) =>
  new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).format(new Date(iso));
export const dayMonth = (date: string) => `${date.slice(8, 10)}/${date.slice(5, 7)}`;
export const todayHere = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());

/** 123.456.789-09 as it is typed */
export const maskCpf = (value: string) => {
  const d = value.replace(/\D/g, '').slice(0, 11);
  return d
    .replace(/^(\d{3})(\d)/, '$1.$2')
    .replace(/^(\d{3})\.(\d{3})(\d)/, '$1.$2.$3')
    .replace(/\.(\d{3})(\d{1,2})$/, '.$1-$2');
};

// --- Who signs, as the stage's draft keeps them (rows may be half filled while typing)

export interface SignerRow {
  name: string;
  email: string;
  /** As typed, with the mask */
  cpf: string;
  /** YYYY-MM-DD when marked as signed by hand */
  signed: string;
}

export const emptyRow = (): SignerRow => ({ name: '', email: '', cpf: '', signed: '' });

/** The draft's rows from the stored value (JSON text) */
export function rowsOf(value: unknown): SignerRow[] {
  if (typeof value !== 'string' || !value) return [];
  try {
    const list = JSON.parse(value) as Partial<SignerRow>[];
    return Array.isArray(list)
      ? list.map((r) => ({
          name: String(r.name ?? ''),
          email: String(r.email ?? ''),
          cpf: r.cpf ? maskCpf(String(r.cpf)) : '',
          signed: String(r.signed ?? ''),
        }))
      : [];
  } catch {
    return [];
  }
}

/**
 * The people to start from when none were saved: the client and the clients invited to the
 * proposal meeting (not the team), with at least two rows
 */
export function startingRows(project: Project, team: string[]): SignerRow[] {
  const rows: SignerRow[] = [];
  if (project.email) rows.push({ ...emptyRow(), name: project.cliente, email: project.email.toLowerCase() });
  for (const email of parseGuests(project.dados.proposta?.reuniao_convidados)) {
    if (rows.length >= MAX_SIGNERS) break;
    if (team.includes(email) || rows.some((r) => r.email === email)) continue;
    rows.push({ ...emptyRow(), email });
  }
  while (rows.length < MIN_SIGNERS) rows.push(emptyRow());
  return rows;
}

export const isBlank = (r: SignerRow) => !r.name.trim() && !r.email.trim() && !r.cpf.trim();
/** What is wrong with each row: blank rows are fine (they are left out) */
export function rowProblems(rows: SignerRow[]) {
  return rows.map((r, i) => {
    if (isBlank(r)) return { name: false, email: false, cpf: false };
    const email = r.email.trim().toLowerCase();
    return {
      name: !r.name.trim(),
      email: !EMAIL_RE.test(email) || rows.findIndex((o) => o.email.trim().toLowerCase() === email) !== i,
      cpf: !!r.cpf.trim() && (!cleanCpf(r.cpf) || rows.findIndex((o) => cleanCpf(o.cpf) === cleanCpf(r.cpf)) !== i),
    };
  });
}

/** The filled rows, ready to save or send */
export const filledRows = (rows: SignerRow[]) => rows.filter((r) => !isBlank(r));

/** "Enviado em 08/12 pelo Assinafy" */
export function sentText(envio: string, enviado: string): string | null {
  if (!enviado) return null;
  const how = envio === 'assinafy' ? 'pelo Assinafy' : envio === 'whatsapp' ? 'por WhatsApp' : envio === 'email' ? 'por e-mail' : '';
  return `Enviado em ${dayMonth(enviado)}${how ? ` ${how}` : ''}`;
}

// --- What was agreed: delivery dates of the next stages, and which optional stages the project takes

/** The plan's fields: [stage, field, label]; optional stages show only when taken */
export const PLAN_FIELDS: { stage: string; field: string; label: string }[] = STAGES.flatMap((s) =>
  s.id === 'obra'
    ? [{ stage: s.id, field: 'inicio', label: 'Início' }]
    : s.fields.some((f) => f.id === 'entrega')
      ? [{ stage: s.id, field: 'entrega', label: 'Entrega' }]
      : [],
);

export interface Plan {
  aprovacao: boolean;
  obra: boolean;
  /** "stage.field" → YYYY-MM-DD or '' */
  dates: Record<string, string>;
}

export const planOf = (project: Project): Plan => ({
  aprovacao: project.aprovacao,
  obra: project.obra,
  dates: Object.fromEntries(
    PLAN_FIELDS.map((p) => {
      const v = project.dados[p.stage]?.[p.field];
      return [`${p.stage}.${p.field}`, typeof v === 'string' ? v : ''];
    }),
  ),
});

