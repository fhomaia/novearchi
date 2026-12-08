import { STAGES, isFileRef, splitDateTime, stageOf, type FieldValue, type Stage, type StageField } from '../../src/projects/stages';
import type { BriefingItem, Project, Signature } from './api';

const money = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

/** A stage field value as the office reads it: "R$ 120.000,00", "05/12/2026", "Sim" */
export function fieldText(field: StageField, value: FieldValue | undefined): string {
  if (value === undefined || value === '') return '—';
  if (isFileRef(value)) return value.name;
  switch (field.type) {
    case 'money':
      return money.format(Number(value));
    case 'date':
    case 'datetime': {
      const { date, time, end } = splitDateTime(String(value));
      const [y, m, d] = date.split('-');
      return `${d}/${m}/${y}${time && end ? `, ${time}–${end}` : time ? ` às ${time}` : ''}`;
    }
    case 'check':
      return value ? 'Sim' : 'Não';
    default:
      return String(value);
  }
}

/** Filled fields of the project's current stage, for its card and list row */
export function stageSummary(project: Project, limit = 2): { label: string; text: string }[] {
  const stage = stageOf(project.etapa);
  const values = project.dados[project.etapa] ?? {};
  return (stage?.fields ?? [])
    .filter((f) => values[f.id] !== undefined && f.type !== 'guests' && f.type !== 'signers' && !f.hidden)
    .slice(0, limit)
    .map((f) => ({ label: f.label, text: fieldText(f, values[f.id]) }));
}

/** "2,4 MB", "180 KB" */
export function sizeLabel(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / 1024 / 1024).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

/** Whole days since the project entered its current stage */
export const daysInStage = (project: Project, now = Date.now()) =>
  Math.max(0, Math.floor((now - new Date(project.etapa_desde).getTime()) / 86_400_000));

export const daysLabel = (days: number) => (days === 0 ? 'desde hoje' : days === 1 ? 'há 1 dia' : `há ${days} dias`);

/** Whether this project goes through a stage (optional ones only when flagged) */
export const goesThrough = (project: Pick<Project, 'aprovacao' | 'obra'>, stage: Stage) =>
  !stage.optional || project[stage.optional];

export const stageTitle = (id: string) => stageOf(id)?.title ?? id;

/** Counts for the home page cards */
export function projectFigures(projects: Project[]) {
  // A refused proposal ends the project in Conclusão, but it is neither done nor ongoing
  const refused = projects.filter((p) => p.dados.proposta?.resultado === 'recusada' && p.etapa === 'conclusao').length;
  const proposals = projects.filter((p) => p.etapa === 'proposta').length;
  const done = projects.filter((p) => p.etapa === 'conclusao').length - refused;
  return { proposals, done, ongoing: projects.length - proposals - done - refused };
}

export { STAGES };

/** "YYYY-MM-DDTHH:MM/HH:MM" with every part, the end after the start; or empty */
export const appointmentComplete = (value: string) => {
  if (value === '') return true;
  const { date, time, end } = splitDateTime(value);
  return /^\d{4}-\d{2}-\d{2}$/.test(date) && /^\d{2}:\d{2}$/.test(time) && /^\d{2}:\d{2}$/.test(end) && end > time;
};

/** How the project stands inside its stage, for the board's cards: what is next, or what happened */
export interface StageStatus {
  text: string;
  /** todo: something to do; late: past due; info: something set ahead; done: the stage's goal reached */
  tone: 'todo' | 'late' | 'info' | 'done';
}

const todayHere = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
const dayMonth = (date: string) => `${date.slice(8, 10)}/${date.slice(5, 7)}`;

/** Where a project stands inside its stage; `signature`, its contract out for e-signature, if any */
/** `briefings`: the project's own (Levantamento says when none was sent yet) */
export function stageStatus(project: Project, signature?: Signature, briefings: BriefingItem[] = []): StageStatus {
  const d = project.dados[project.etapa] ?? {};
  const str = (id: string) => (typeof d[id] === 'string' ? (d[id] as string) : '');
  const today = todayHere();
  /** A booked appointment: ahead, or already gone by */
  const booked = (id: string, what: string): StageStatus | null => {
    const { date, time } = splitDateTime(str(id));
    if (!date) return null;
    return date >= today ? { text: `${what} ${dayMonth(date)}${time ? ` às ${time}` : ''}`, tone: 'info' } : null;
  };

  switch (project.etapa) {
    case 'proposta': {
      if (str('enviada')) return { text: `Proposta enviada em ${dayMonth(str('enviada'))}`, tone: 'done' };
      if (!str('reuniao')) return { text: 'Agendar reunião', tone: 'todo' };
      return booked('reuniao', 'Reunião') ?? { text: 'Enviar proposta', tone: 'todo' };
    }
    case 'contrato': {
      if (str('assinado')) return { text: `Contrato assinado em ${dayMonth(str('assinado'))}`, tone: 'done' };
      // Sent by the platform: waiting for the signed copy to come back
      if (str('enviado') && str('envio') !== 'assinafy') {
        return { text: 'Aguardando contrato assinado', tone: 'info' };
      }
      if (str('envio') === 'assinafy' && signature?.status === 'pending') {
        const done = signature.signers.filter((s) => s.signed_at).length;
        return { text: `Assinaturas: ${done} de ${signature.signers.length}`, tone: 'info' };
      }
      if (signature?.status === 'rejected') return { text: 'Assinatura recusada', tone: 'late' };
      if (str('enviado')) return { text: `Contrato enviado em ${dayMonth(str('enviado'))}`, tone: 'info' };
      return { text: 'Enviar contrato', tone: 'todo' };
    }
    case 'levantamento': {
      if (!str('visita')) {
        return briefings.length ? { text: 'Agendar visita', tone: 'todo' } : { text: 'Enviar briefing', tone: 'todo' };
      }
      const visita = splitDateTime(str('visita')).date;
      return booked('visita', 'Visita') ?? { text: `Visita feita em ${dayMonth(visita)}`, tone: 'done' };
    }
    case 'preliminar':
    case 'anteprojeto':
    case 'executivo': {
      const entrega = str('entrega');
      if (!entrega) return { text: 'Definir entrega', tone: 'todo' };
      return entrega < today
        ? { text: `Entrega atrasada (${dayMonth(entrega)})`, tone: 'late' }
        : { text: `Entrega ${dayMonth(entrega)}`, tone: 'info' };
    }
    case 'prefeitura': {
      const situacao = str('situacao');
      if (situacao === 'Aprovado') return { text: 'Aprovado', tone: 'done' };
      if (situacao === 'Exigência') return { text: 'Responder exigência', tone: 'late' };
      if (str('protocolado')) return { text: `Em análise desde ${dayMonth(str('protocolado'))}`, tone: 'info' };
      return { text: 'Protocolar', tone: 'todo' };
    }
    case 'obra': {
      const visit = booked('visita', 'Visita');
      if (visit) return visit;
      if (str('termino')) return { text: `Término previsto ${dayMonth(str('termino'))}`, tone: 'info' };
      if (str('inicio')) return { text: `Obra iniciada em ${dayMonth(str('inicio'))}`, tone: 'info' };
      return { text: 'Definir início', tone: 'todo' };
    }
    case 'conclusao':
      if (project.dados.proposta?.resultado === 'recusada') {
        const on = String(project.dados.proposta?.respondida ?? '');
        return { text: on ? `Encerrado em ${dayMonth(on)}` : 'Encerrado', tone: 'info' };
      }
      return str('concluido')
        ? { text: `Concluído em ${dayMonth(str('concluido'))}`, tone: 'done' }
        : { text: 'Concluir', tone: 'todo' };
    default:
      return { text: stageTitle(project.etapa), tone: 'info' };
  }
}
