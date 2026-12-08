// Stages a project goes through, in order, and the fields the office fills in each one.
// Shared by the admin area (board, cards, forms) and the Worker (validation). The fields are
// stored as JSON, so adding, renaming or removing one here needs no database migration.

export type FieldType = 'money' | 'date' | 'datetime' | 'number' | 'check' | 'text' | 'select' | 'file';

export interface StageField {
  id: string;
  label: string;
  type: FieldType;
  /** Choices of a 'select' field */
  options?: readonly string[];
  /**
   * A 'file' field that can be sent to the client by email or WhatsApp: what it is, for the
   * messages ("a proposta"), and the date field that records when it went out
   */
  send?: { what: string; title: string; dateField: string };
  /**
   * A 'date' or 'datetime' field that is an appointment: it shows in the calendar (and goes to
   * Google Calendar) with this title, followed by the project's name
   */
  agenda?: { title: string; kind: AgendaKind };
}

/** Kinds of appointment, each with its colour in the calendar */
export type AgendaKind = 'reuniao' | 'visita' | 'entrega';

/** Optional stages are switched on per project with these flags */
export type OptionalFlag = 'aprovacao' | 'obra';

export interface Stage {
  id: string;
  title: string;
  /** Only for projects that need it */
  optional?: OptionalFlag;
  fields: readonly StageField[];
}

const delivery = (stage: string): StageField[] => [
  { id: 'entrega', label: 'Entrega prevista', type: 'date', agenda: { title: `Entrega do ${stage}`, kind: 'entrega' } },
  { id: 'revisoes', label: 'Nº de revisões', type: 'number' },
];

export const STAGES: readonly Stage[] = [
  {
    id: 'proposta',
    title: 'Proposta',
    fields: [
      { id: 'valor', label: 'Valor proposto', type: 'money' },
      { id: 'enviada', label: 'Enviada em', type: 'date' },
      { id: 'validade', label: 'Validade', type: 'date' },
      {
        id: 'reuniao',
        label: 'Reunião de apresentação',
        type: 'datetime',
        agenda: { title: 'Apresentação da proposta', kind: 'reuniao' },
      },
      {
        id: 'arquivo',
        label: 'Arquivo da proposta',
        type: 'file',
        send: { what: 'a proposta', title: 'Proposta', dateField: 'enviada' },
      },
    ],
  },
  {
    id: 'contrato',
    title: 'Contrato',
    fields: [
      { id: 'valor', label: 'Valor fechado', type: 'money' },
      { id: 'assinado', label: 'Assinado em', type: 'date' },
    ],
  },
  {
    id: 'levantamento',
    title: 'Levantamento',
    fields: [
      { id: 'visita', label: 'Visita', type: 'datetime', agenda: { title: 'Visita de levantamento', kind: 'visita' } },
      { id: 'medidas', label: 'Medidas feitas', type: 'check' },
      { id: 'fotos', label: 'Fotos feitas', type: 'check' },
    ],
  },
  { id: 'preliminar', title: 'Preliminar', fields: delivery('preliminar') },
  { id: 'anteprojeto', title: 'Anteprojeto', fields: delivery('anteprojeto') },
  {
    id: 'prefeitura',
    title: 'Aprovação na prefeitura',
    optional: 'aprovacao',
    fields: [
      { id: 'protocolo', label: 'Protocolo', type: 'text' },
      { id: 'protocolado', label: 'Protocolado em', type: 'date' },
      { id: 'situacao', label: 'Situação', type: 'select', options: ['Em análise', 'Exigência', 'Aprovado'] },
    ],
  },
  { id: 'executivo', title: 'Executivo', fields: delivery('executivo') },
  {
    id: 'obra',
    title: 'Acompanhamento de obra',
    optional: 'obra',
    fields: [
      { id: 'inicio', label: 'Início', type: 'date' },
      { id: 'termino', label: 'Previsão de término', type: 'date' },
      { id: 'visita', label: 'Próxima visita', type: 'datetime', agenda: { title: 'Visita de obra', kind: 'visita' } },
    ],
  },
  { id: 'conclusao', title: 'Conclusão', fields: [{ id: 'concluido', label: 'Concluído em', type: 'date' }] },
];

/** An attached file; the bytes live in R2, under projects/<project id>/<id> */
export interface FileRef {
  id: string;
  name: string;
  size: number;
  type: string;
  /** When it was uploaded */
  at: string;
}

export type FieldValue = string | number | boolean | FileRef;

export const isFileRef = (value: unknown): value is FileRef => {
  if (!value || typeof value !== 'object') return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.id === 'string' && /^[0-9a-f-]{36}$/.test(v.id) && typeof v.name === 'string' &&
    typeof v.size === 'number' && typeof v.type === 'string' && typeof v.at === 'string'
  );
};
/** Filled fields, by stage id and then field id */
export type StageData = Record<string, Record<string, FieldValue>>;

export const stageOf = (id: string) => STAGES.find((s) => s.id === id);

const MAX_TEXT = 500;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const DATETIME_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;

/** A field value as the config allows it, or undefined to drop it (empty or the wrong kind) */
function cleanValue(field: StageField, value: unknown): FieldValue | undefined {
  switch (field.type) {
    case 'money':
    case 'number':
      return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : undefined;
    case 'check':
      return value === true ? true : undefined;
    case 'date':
      return typeof value === 'string' && DATE_RE.test(value) ? value : undefined;
    // Local time in Brasília, as the datetime-local input gives it; a bare date is an all-day one
    case 'datetime':
      return typeof value === 'string' && (DATETIME_RE.test(value) || DATE_RE.test(value)) ? value : undefined;
    case 'select':
      return typeof value === 'string' && field.options?.includes(value) ? value : undefined;
    case 'file':
      return isFileRef(value)
        ? { id: value.id, name: value.name.slice(0, MAX_TEXT), size: value.size, type: value.type.slice(0, 100), at: value.at }
        : undefined;
    case 'text': {
      const text = typeof value === 'string' ? value.trim().slice(0, MAX_TEXT) : '';
      return text || undefined;
    }
  }
}

/** Keeps only known stages and fields with valid values; anything else is dropped */
export function cleanStageData(value: unknown): StageData {
  const data: StageData = {};
  if (!value || typeof value !== 'object' || Array.isArray(value)) return data;
  for (const stage of STAGES) {
    const raw = (value as Record<string, unknown>)[stage.id];
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) continue;
    const fields: Record<string, FieldValue> = {};
    for (const field of stage.fields) {
      const v = cleanValue(field, (raw as Record<string, unknown>)[field.id]);
      if (v !== undefined) fields[field.id] = v;
    }
    if (Object.keys(fields).length) data[stage.id] = fields;
  }
  return data;
}

/** Where a client came from; some ask for a detail */
export const ORIGINS: readonly { id: string; label: string; detail?: string }[] = [
  { id: 'instagram', label: 'Instagram' },
  { id: 'indicacao', label: 'Indicação', detail: 'Indicado por quem?' },
  { id: 'recorrente', label: 'Cliente recorrente' },
  { id: 'google', label: 'Google' },
  { id: 'outro', label: 'Outro', detail: 'Qual?' },
];

export const originOf = (id: string) => ORIGINS.find((o) => o.id === id);

/** An appointment taken from a project's fields, for the calendar */
export interface Appointment {
  projectId: string;
  project: string;
  stage: string;
  field: string;
  title: string;
  kind: AgendaKind;
  /** YYYY-MM-DD */
  date: string;
  /** HH:MM, absent for all-day ones */
  time?: string;
}

/** Every appointment in a project's filled fields */
export function appointmentsOf(project: { id: string; nome: string; dados: StageData }): Appointment[] {
  return STAGES.flatMap((stage) =>
    stage.fields.flatMap((field) => {
      const value = project.dados[stage.id]?.[field.id];
      if (!field.agenda || typeof value !== 'string' || !value) return [];
      const [date, time] = value.split('T');
      return [{
        projectId: project.id, project: project.nome, stage: stage.id, field: field.id,
        title: field.agenda.title, kind: field.agenda.kind, date, ...(time ? { time } : {}),
      }];
    }),
  );
}
