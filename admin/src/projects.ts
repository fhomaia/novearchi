import { STAGES, isFileRef, splitDateTime, stageOf, type FieldValue, type Stage, type StageField } from '../../src/projects/stages';
import type { Project } from './api';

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
    .filter((f) => values[f.id] !== undefined && f.type !== 'guests')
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
  const proposals = projects.filter((p) => p.etapa === 'proposta').length;
  const done = projects.filter((p) => p.etapa === 'conclusao').length;
  return { proposals, done, ongoing: projects.length - proposals - done };
}

export { STAGES };

/** "YYYY-MM-DDTHH:MM/HH:MM" with every part, the end after the start; or empty */
export const appointmentComplete = (value: string) => {
  if (value === '') return true;
  const { date, time, end } = splitDateTime(value);
  return /^\d{4}-\d{2}-\d{2}$/.test(date) && /^\d{2}:\d{2}$/.test(time) && /^\d{2}:\d{2}$/.test(end) && end > time;
};
