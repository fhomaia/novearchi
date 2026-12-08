// Stages a project goes through, in order, and the fields the office fills in each one.
// Shared by the admin area (board, cards, forms) and the Worker (validation). The fields are
// stored as JSON, so adding, renaming or removing one here needs no database migration.

export type FieldType = 'money' | 'date' | 'datetime' | 'number' | 'check' | 'text' | 'select' | 'file' | 'guests' | 'signers';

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
  /** A 'file' field that can go out for e-signature (Assinafy); the signed copy lands in `signedFile` */
  sign?: { signedFile: string; dateField: string };
  /**
   * A 'date' or 'datetime' field that is an appointment: it shows in the calendar (and goes to
   * Google Calendar) with this title, followed by the project's name
   */
  agenda?: { title: string; kind: AgendaKind };
  /** A 'guests' field: the appointment field whose Google event they are invited to */
  guestsOf?: string;
  /** Kept by the system, never shown as a field to fill (e.g. how the contract went out) */
  hidden?: boolean;
  /** Shown (and kept) only while another field of the stage has one of these values */
  showWhen?: { field: string; values: readonly string[] };
}

/** Shown when the contract went out by the platform (email or WhatsApp), not by Assinafy */
const MANUAL = { field: 'envio', values: ['email', 'whatsapp'] } as const;

/** The guests field of an appointment: emails, comma-separated, invited to its Google event */
const guests = (of: string): StageField => ({ id: `${of}_convidados`, label: 'Convidados', type: 'guests', guestsOf: of });

const EMAIL_RE = /^[^\s@,]+@[^\s@,]+\.[^\s@,]+$/;
export const MAX_GUESTS = 20;

/** Valid, distinct, lower-case guest emails from a comma-separated text */
export function parseGuests(value: unknown): string[] {
  if (typeof value !== 'string') return [];
  const seen = new Set<string>();
  for (const part of value.split(',')) {
    const email = part.trim().toLowerCase();
    if (EMAIL_RE.test(email) && email.length <= 200) seen.add(email);
  }
  return [...seen].slice(0, MAX_GUESTS);
}

/** Kinds of appointment, each with its colour in the calendar */
export type AgendaKind = 'reuniao' | 'visita' | 'entrega' | 'evento';

/** Optional stages are switched on per project with these flags */
export type OptionalFlag = 'aprovacao' | 'obra';

export interface Stage {
  id: string;
  title: string;
  /** Only for projects that need it */
  optional?: OptionalFlag;
  fields: readonly StageField[];
  /**
   * Steps inside the stage's panel, each with its fields (by id), in order. A step is done once its
   * `doneWhen` field is filled; the panel opens on the first step not done
   */
  steps?: readonly {
    title: string;
    fields: readonly string[];
    doneWhen: string;
    /** The project's briefings (Levantamento): done once one of them is answered, not by a field */
    briefing?: true;
  }[];
}

const delivery = (stage: string): StageField[] => [
  { id: 'entrega', label: 'Entrega prevista', type: 'date', agenda: { title: `Entrega do ${stage}`, kind: 'entrega' } },
  { id: 'revisoes', label: 'Nº de revisões', type: 'number' },
];

export const STAGES: readonly Stage[] = [
  {
    id: 'proposta',
    title: 'Proposta',
    // First the presentation meeting is booked; then the proposal itself (the meeting only shown)
    steps: [
      { title: 'Agendamento', fields: ['reuniao', 'reuniao_convidados'], doneWhen: 'reuniao' },
      { title: 'Proposta', fields: ['valor', 'enviada', 'validade', 'arquivo'], doneWhen: 'enviada' },
    ],
    fields: [
      {
        id: 'reuniao',
        label: 'Reunião de apresentação',
        type: 'datetime',
        agenda: { title: 'Apresentação da proposta', kind: 'reuniao' },
      },
      guests('reuniao'),
      { id: 'valor', label: 'Valor proposto', type: 'money' },
      { id: 'enviada', label: 'Enviada em', type: 'date' },
      { id: 'validade', label: 'Validade', type: 'date' },
      {
        id: 'arquivo',
        label: 'Arquivo da proposta',
        type: 'file',
        send: { what: 'a proposta', title: 'Proposta', dateField: 'enviada' },
      },
      // The client's answer, set by the "aceita" / "recusada" buttons (which also move the project)
      { id: 'resultado', label: 'Resposta do cliente', type: 'select', options: ['aceita', 'recusada'], hidden: true },
      { id: 'respondida', label: 'Respondida em', type: 'date', hidden: true },
    ],
  },
  {
    id: 'contrato',
    title: 'Contrato',
    // First the contract goes out (file, who signs, how); then the signatures; then what was agreed
    // (value, deadlines, optional stages), which may be filled while the signatures are pending
    steps: [
      { title: 'Envio', fields: ['arquivo', 'assinantes'], doneWhen: 'enviado' },
      { title: 'Assinaturas', fields: ['enviado', 'assinado', 'assinado_arquivo'], doneWhen: 'assinado' },
      { title: 'Acordo', fields: ['valor', 'pagamento', 'parcelas'], doneWhen: 'valor' },
    ],
    fields: [
      {
        id: 'arquivo',
        label: 'Arquivo do contrato',
        type: 'file',
        send: { what: 'o contrato', title: 'Contrato', dateField: 'enviado' },
        sign: { signedFile: 'assinado_arquivo', dateField: 'assinado' },
      },
      { id: 'assinantes', label: 'Quem assina', type: 'signers' },
      // How it went out: assinafy, email or whatsapp
      { id: 'envio', label: 'Enviado por', type: 'select', options: ['assinafy', 'email', 'whatsapp'], hidden: true },
      // Filled by hand only when it went out by the platform; with Assinafy, Assinafy fills them
      { id: 'enviado', label: 'Enviado em', type: 'date', showWhen: MANUAL },
      { id: 'assinado', label: 'Assinado em', type: 'date', showWhen: MANUAL },
      { id: 'assinado_arquivo', label: 'Contrato assinado', type: 'file', showWhen: MANUAL },
      { id: 'valor', label: 'Valor fechado', type: 'money' },
      {
        id: 'pagamento',
        label: 'Forma de pagamento',
        type: 'select',
        options: ['À vista', 'Parcelado', 'Entrada + parcelas', 'Por etapa do projeto'],
      },
      {
        id: 'parcelas',
        label: 'Nº de parcelas',
        type: 'number',
        showWhen: { field: 'pagamento', values: ['Parcelado', 'Entrada + parcelas'] },
      },
    ],
  },
  {
    id: 'levantamento',
    title: 'Levantamento',
    // The family's briefings first (one or more, sent from here), then the visit
    steps: [
      { title: 'Briefing', fields: [], doneWhen: 'briefing', briefing: true },
      { title: 'Agendamento da visita', fields: ['visita', 'visita_convidados'], doneWhen: 'visita' },
    ],
    fields: [
      { id: 'visita', label: 'Visita de levantamento', type: 'datetime', agenda: { title: 'Visita de levantamento', kind: 'visita' } },
      guests('visita'),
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
      { id: 'inicio', label: 'Início', type: 'date', agenda: { title: 'Início da obra', kind: 'entrega' } },
      { id: 'termino', label: 'Previsão de término', type: 'date', agenda: { title: 'Término previsto da obra', kind: 'entrega' } },
      { id: 'visita', label: 'Próxima visita', type: 'datetime', agenda: { title: 'Visita de obra', kind: 'visita' } },
      guests('visita'),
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
/** Start and, optionally, end: 2026-12-10T15:30 or 2026-12-10T15:30/17:00 (local time in Brasília) */
const DATETIME_RE = /^\d{4}-\d{2}-\d{2}T(\d{2}:\d{2})(?:\/(\d{2}:\d{2}))?$/;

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
      if (typeof value !== 'string') return undefined;
      if (DATE_RE.test(value)) return value;
      {
        const m = DATETIME_RE.exec(value);
        // The end, when given, comes after the start on the same day
        return m && (!m[2] || m[2] > m[1]) ? value : undefined;
      }
    case 'select':
      return typeof value === 'string' && field.options?.includes(value) ? value : undefined;
    case 'guests': {
      const list = parseGuests(value);
      return list.length ? list.join(',') : undefined;
    }
    case 'signers': {
      const list = parseSigners(value);
      return list.length ? JSON.stringify(list) : undefined;
    }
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
  /** HH:MM when it was given; otherwise the calendar takes an hour */
  end?: string;
  /** Emails invited to it */
  guests?: string[];
  /** Who made it, for events made in the calendar (the projects' appointments don't say) */
  by?: string;
}

/**
 * When an event made in the calendar happens: a whole day (2026-12-10) or a start and an end on one
 * day (2026-12-10T15:30/17:00)
 */
export function validWhen(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  if (DATE_RE.test(value)) return true;
  const m = DATETIME_RE.exec(value);
  return !!m && !!m[2] && m[2] > m[1];
}

/** Day, start and end of a 'datetime' value ("2026-12-10T15:30/17:00"); missing parts empty */
export function splitDateTime(value: string): { date: string; time: string; end: string } {
  const [date = '', rest = ''] = value.split('T');
  const [time = '', end = ''] = rest.split('/');
  return { date, time, end };
}

/**
 * Every appointment in a project's filled fields; an optional stage the project doesn't take (its
 * flag off) has none, even with dates left in it
 */
export function appointmentsOf(project: {
  id: string;
  nome: string;
  dados: StageData;
  aprovacao?: boolean | number;
  obra?: boolean | number;
}): Appointment[] {
  return STAGES.flatMap((stage) =>
    stage.optional && project[stage.optional] !== undefined && !project[stage.optional]
      ? []
      : stage.fields.flatMap((field) => {
          const value = project.dados[stage.id]?.[field.id];
          if (!field.agenda || typeof value !== 'string' || !value) return [];
          const { date, time, end } = splitDateTime(value);
          const invited = parseGuests(project.dados[stage.id]?.[`${field.id}_convidados`]);
          return [{
            projectId: project.id, project: project.nome, stage: stage.id, field: field.id,
            title: field.agenda.title, kind: field.agenda.kind, date, ...(time ? { time } : {}), ...(end ? { end } : {}),
            ...(invited.length ? { guests: invited } : {}),
          }];
        }),
  );
}

/** A CPF with valid check digits (formatting ignored); the 11 digits, or null */
export function cleanCpf(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const digits = value.replace(/\D/g, '');
  if (digits.length !== 11 || /^(\d)\1{10}$/.test(digits)) return null;
  const check = (len: number) => {
    let sum = 0;
    for (let i = 0; i < len; i++) sum += Number(digits[i]) * (len + 1 - i);
    const rest = (sum * 10) % 11;
    return rest === 10 ? 0 : rest;
  };
  return check(9) === Number(digits[9]) && check(10) === Number(digits[10]) ? digits : null;
}

/** 123.456.789-09 */
export const formatCpf = (digits: string) => digits.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, '$1.$2.$3-$4');

/** People signing a contract: at least one; the free plan of Assinafy takes up to three */
export const MIN_SIGNERS = 1;
export const MAX_SIGNERS = 3;

/** Someone who signs the contract; `signed` is the day they signed, when marked by hand */
export interface ContractSigner {
  name: string;
  email: string;
  /** 11 digits, or empty: only Assinafy needs it */
  cpf: string;
  /** YYYY-MM-DD, or empty while they haven't */
  signed: string;
}

/** The people of a 'signers' field (stored as JSON text): the valid ones, at most MAX_SIGNERS */
export function parseSigners(value: unknown): ContractSigner[] {
  let list: unknown = value;
  if (typeof value === 'string') {
    try {
      list = JSON.parse(value);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(list)) return [];
  const out: ContractSigner[] = [];
  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const v = item as Record<string, unknown>;
    const name = typeof v.name === 'string' ? v.name.trim().slice(0, MAX_TEXT) : '';
    const email = typeof v.email === 'string' ? v.email.trim().toLowerCase() : '';
    if (!name || !EMAIL_RE.test(email) || email.length > 200) continue;
    if (out.some((s) => s.email === email)) continue;
    const signed = typeof v.signed === 'string' && DATE_RE.test(v.signed) ? v.signed : '';
    out.push({ name, email, cpf: cleanCpf(v.cpf) ?? '', signed });
    if (out.length === MAX_SIGNERS) break;
  }
  return out;
}
