import { useEffect, useState, type ReactNode } from 'react';
import {
  ApiError,
  projectFileUrl,
  signatures as signaturesApi,
  type AssinafyQuota,
  type Project,
  type Signature,
} from './api';
import { sizeLabel } from './projects';
import { useSession } from './session';
import { FileTile } from './FileTile';
import DateInput from './DateInput';
import { Icon } from './icons';
import {
  MAX_SIGNERS,
  MIN_SIGNERS,
  STAGES,
  cleanCpf,
  isFileRef,
  stageOf,
  type FileRef,
} from '../../src/projects/stages';
import { addDays, toHHMM, useBusy } from './busy';
import {
  PLAN_FIELDS,
  emptyRow,
  filledRows,
  maskCpf,
  rowProblems,
  todayHere,
  when,
  type Plan,
  type SignerRow,
} from './contract';

/** Step 1: name, email and CPF of each person who signs (2 or 3) */
export function SignersEditor({
  rows,
  onChange,
  tried,
}: {
  rows: SignerRow[];
  onChange: (rows: SignerRow[]) => void;
  tried: boolean;
}) {
  const problems = rowProblems(rows);
  const set = (i: number, key: keyof SignerRow, value: string) =>
    onChange(rows.map((r, j) => (j === i ? { ...r, [key]: value } : r)));
  return (
    <div className="signers-editor">
      <span className="file-field-label">Quem assina</span>
      <div className="signer-rows">
        {rows.map((r, i) => (
          <fieldset key={i} className="signer-row">
            <legend>
              Pessoa {i + 1}
              {rows.length > MIN_SIGNERS && (
                <button
                  type="button"
                  className="link-danger"
                  onClick={() => onChange(rows.filter((_, j) => j !== i))}
                  aria-label={`Tirar a pessoa ${i + 1}`}
                >
                  <Icon name="close" size={12} />
                  Tirar
                </button>
              )}
            </legend>
            <label className="field">
              <span>Nome completo</span>
              <input
                value={r.name}
                onChange={(e) => set(i, 'name', e.target.value)}
                maxLength={200}
                autoComplete="off"
              />
              {tried && problems[i].name && <span className="error small">Coloque o nome completo.</span>}
            </label>
            <label className="field">
              <span>E-mail</span>
              <input
                type="email"
                value={r.email}
                onChange={(e) => set(i, 'email', e.target.value)}
                maxLength={200}
                autoComplete="off"
              />
              {tried && problems[i].email && <span className="error small">E-mail inválido ou repetido.</span>}
            </label>
            <label className="field">
              <span>CPF</span>
              <input
                value={r.cpf}
                onChange={(e) => set(i, 'cpf', maskCpf(e.target.value))}
                inputMode="numeric"
                placeholder="000.000.000-00"
                autoComplete="off"
              />
              {(tried || r.cpf.length === 14) && problems[i].cpf && (
                <span className="error small">CPF inválido ou repetido.</span>
              )}
            </label>
          </fieldset>
        ))}
      </div>
      {rows.length < MAX_SIGNERS ? (
        <button type="button" className="link-btn signer-add" onClick={() => onChange([...rows, emptyRow()])}>
          <Icon name="plus" size={14} />
          Adicionar pessoa
        </button>
      ) : (
        <span className="small muted">
          Até {MAX_SIGNERS} pessoas por contrato (limite do plano gratuito do Assinafy).
        </span>
      )}
    </div>
  );
}

const SEND_ERRORS: Record<string, string> = {
  quota: 'O limite de documentos do Assinafy deste mês acabou. Envie por e-mail ou WhatsApp.',
  invalid_email: 'O Assinafy não aceitou um dos e-mails. Confira e tente de novo.',
  already_pending: 'Este contrato já está aguardando assinaturas no Assinafy.',
  missing_file: 'Anexe o arquivo do contrato antes de enviar.',
  invalid_signers: 'Confira nome, e-mail e CPF de cada pessoa.',
};

/**
 * Step 1, at the end: how the contract goes out. By Assinafy (e-signature, followed here) or by
 * email / WhatsApp from the platform (the signatures are then marked by hand)
 */
type Method = 'assinafy' | 'manual';
/** The way to send contracts last chosen, on this browser */
const METHOD_KEY = 'nove.contrato.envio';

export function ContractSend({
  project,
  file,
  rows,
  save,
  onSent,
  manual,
  signers,
}: {
  project: Project;
  file: FileRef | null;
  rows: SignerRow[];
  /** Saves the stage as it is (who signs) before anything goes out; false when it couldn't */
  save: () => Promise<boolean>;
  /** After it went: the panel moves to step 2 */
  onSent: () => void;
  /** The platform's own email and WhatsApp buttons */
  manual: ReactNode;
  /** Who signs: only Assinafy asks */
  signers: ReactNode;
}) {
  const { signatures, signing, patchSignature, patchProject } = useSession();
  const signature = signatures?.find((s) => s.project_id === project.id);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  // One way is chosen, and shows open: the one this contract went out by, else the last one chosen
  // here, else Assinafy when it is set up
  const [picked, setPicked] = useState<Method | null>(() => {
    const envio = project.dados.contrato?.envio;
    if (envio === 'assinafy') return 'assinafy';
    if (envio === 'email' || envio === 'whatsapp') return 'manual';
    const last = localStorage.getItem(METHOD_KEY);
    return last === 'assinafy' || last === 'manual' ? last : null;
  });
  // Whether Assinafy is set up may arrive a moment later
  const open: Method = picked === 'assinafy' && !signing ? 'manual' : (picked ?? (signing ? 'assinafy' : 'manual'));
  const choose = (which: Method) => {
    setPicked(which);
    localStorage.setItem(METHOD_KEY, which);
  };
  // Goes in the body of Assinafy's invitation, whose own text only says "a document"
  const [message, setMessage] = useState(
    `Olá! Segue o contrato do projeto ${project.nome} para assinatura. Qualquer dúvida, estamos à disposição.\n\nNove Arquitetura`,
  );
  const [error, setError] = useState<string | null>(null);
  // What is left of Assinafy's documents: asked when this shows, and again after each send
  const [quota, setQuota] = useState<AssinafyQuota | null>(null);
  const [quotaAsked, setQuotaAsked] = useState(0);
  useEffect(() => {
    if (!signing) return;
    let stale = false;
    signaturesApi.quota().then(
      (q) => !stale && setQuota(q),
      () => {},
    );
    return () => {
      stale = true;
    };
  }, [signing, quotaAsked]);

  const people = filledRows(rows);
  const problems = rowProblems(rows);
  const valid = problems.every((p) => !p.name && !p.email && !p.cpf);
  const enough = people.length >= MIN_SIGNERS && valid;
  const withCpf = enough && people.every((r) => cleanCpf(r.cpf));
  const pending = signature?.status === 'pending';

  // By the platform only the file is needed; Assinafy also needs who signs
  const why = !file ? 'Anexe o arquivo do contrato.' : null;
  const assinafyWhy =
    why ??
    (!valid
      ? 'Confira os dados de quem assina: há nome, e-mail ou CPF faltando, inválido ou repetido.'
      : !enough
        ? 'Preencha nome e e-mail de quem assina.'
        : null) ??
    (!signing
      ? 'O Assinafy ainda não foi configurado no servidor.'
      : pending
        ? 'Já está aguardando assinaturas no Assinafy: acompanhe na parte 2.'
        : quota?.left === 0
          ? 'Os envios do Assinafy deste mês acabaram. Envie pela plataforma.'
        : !withCpf
          ? 'O Assinafy pede o CPF de cada pessoa.'
          : null);

  const sendAssinafy = async () => {
    setBusy(true);
    setError(null);
    try {
      if (!(await save())) throw new Error('save');
      const r = await signaturesApi.send(
        project.id,
        people.map((p) => ({
          name: p.name.trim(),
          email: p.email.trim().toLowerCase(),
          cpf: cleanCpf(p.cpf)!,
        })),
        message,
      );
      patchSignature(r.signature);
      setQuotaAsked((n) => n + 1);
      patchProject(project.id, r.project);
      setConfirm(false);
      onSent();
    } catch (err) {
      const code = err instanceof ApiError ? err.code : undefined;
      setError((code && SEND_ERRORS[code]) ?? 'Não foi possível enviar para o Assinafy. Tente de novo.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="contract-send" role="radiogroup" aria-labelledby="contract-send-label">
      <span className="file-field-label" id="contract-send-label">
        Como enviar
      </span>
      <div className={`send-option${open === 'assinafy' ? ' is-open' : ''}`}>
        <button
          type="button"
          className="send-option-head"
          role="radio"
          aria-checked={open === 'assinafy'}
          onClick={() => choose('assinafy')}
        >
          <span className="send-option-text">
            <strong>Assinatura digital pelo Assinafy</strong>
            <span className="small muted">
              O Assinafy envia o contrato por e-mail a cada pessoa e avisa aqui quando assinarem.
            </span>
            {quota && (
              <span className={`quota${quota.left === 0 ? ' is-out' : quota.left <= 2 ? ' is-low' : ''}`}>
                <span className="quota-bar" aria-hidden="true">
                  <span style={{ width: `${(quota.left / Math.max(quota.limit, 1)) * 100}%` }} />
                </span>
                {quota.left} de {quota.limit} {quota.limit === 1 ? 'envio restante' : 'envios restantes'}
                {quota.renews && ` · renova em ${quota.renews.slice(8, 10)}/${quota.renews.slice(5, 7)}`}
              </span>
            )}
          </span>
          <span className="send-option-radio" aria-hidden="true" />
        </button>
        {open === 'assinafy' && (
          <div className="send-option-body">
            {signers}
            {file && (
              <label className="field send-option-message">
                <span>Mensagem no convite</span>
                <textarea rows={4} value={message} onChange={(e) => setMessage(e.target.value)} maxLength={1000} />
                <span className="field-hint">
                  O assunto do e-mail será "Você tem um documento para assinar - {file?.name}".
                </span>
              </label>
            )}
            {confirm ? (
              <span className="event-delete">
                <span className="small">
                  Enviar para {people.length === 1 ? '1 pessoa' : `${people.length} pessoas`}?
                </span>
                <button type="button" className="btn btn-outline btn-compact" onClick={() => setConfirm(false)}>
                  Não
                </button>
                <button type="button" className="btn btn-orange btn-compact" disabled={busy} onClick={sendAssinafy}>
                  {busy ? 'Enviando…' : 'Enviar'}
                </button>
              </span>
            ) : (
              <button
                type="button"
                className="btn btn-orange btn-compact"
                disabled={!!assinafyWhy}
                onClick={() => setConfirm(true)}
              >
                <Icon name="send" size={14} />
                Enviar pelo Assinafy
              </button>
            )}
            {assinafyWhy && <span className="small muted">{assinafyWhy}</span>}
            {error && <span className="error small">{error}</span>}
          </div>
        )}
      </div>
      <div className={`send-option${open === 'manual' ? ' is-open' : ''}`}>
        <button
          type="button"
          className="send-option-head"
          role="radio"
          aria-checked={open === 'manual'}
          onClick={() => choose('manual')}
        >
          <span className="send-option-text">
            <strong>Pela plataforma, por e-mail ou WhatsApp</strong>
            <span className="small muted">
              Sem assinatura digital: o contrato vai para o cliente, e a cópia assinada você anexa na parte 2.
            </span>
          </span>
          <span className="send-option-radio" aria-hidden="true" />
        </button>
        {open === 'manual' && (
          <div className="send-option-body">{why ? <span className="small muted">{why}</span> : manual}</div>
        )}
      </div>
    </div>
  );
}

const STATUS_TEXT: Record<Signature['status'], string> = {
  pending: 'Aguardando assinaturas',
  signed: 'Assinado por todos',
  rejected: 'Assinatura recusada',
  cancelled: 'Envio cancelado',
  expired: 'Prazo de assinatura vencido',
  failed: 'O Assinafy não conseguiu processar o arquivo',
};

/** Step 2, sent by Assinafy: who signed (as Assinafy says), reminders, links, cancel */
export function AssinafyStatus({
  project,
  file,
  onBack,
}: {
  project: Project;
  file: FileRef | null;
  onBack: () => void;
}) {
  const signedCopyValue = project.dados.contrato?.assinado_arquivo;
  const signedCopy = isFileRef(signedCopyValue) ? signedCopyValue : null;
  const { signatures, patchSignature, patchProject } = useSession();
  const signature = signatures?.find((s) => s.project_id === project.id);
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmCancel, setConfirmCancel] = useState(false);

  // Seen here: the bell stops counting it
  useEffect(() => {
    if (!signature?.unseen) return;
    signaturesApi.seen(project.id).then(
      () => patchSignature({ ...signature, unseen: false }),
      () => {},
    );
  }, [signature, project.id, patchSignature]);

  // Everyone signed and Assinafy is still certifying the document (it takes a moment): asks again
  // by itself, a few times, until the signed copy is here
  const certifying =
    signature?.status === 'pending' && signature.signers.length > 0 && signature.signers.every((s) => s.signed_at);
  const [tries, setTries] = useState(0);
  useEffect(() => {
    if (!certifying || tries >= 6) return;
    const timer = setTimeout(() => {
      signaturesApi.refresh(project.id).then(
        (r) => {
          patchSignature(r.signature);
          if (r.project) patchProject(project.id, r.project);
          setTries((n) => n + 1);
        },
        () => setTries((n) => n + 1),
      );
    }, 8000);
    return () => clearTimeout(timer);
  }, [certifying, tries, project.id, patchSignature, patchProject]);

  if (!signature) return <span className="small muted">Carregando as assinaturas…</span>;

  const run = async (key: string, work: () => Promise<void>, failure: string) => {
    setBusy(key);
    setError(null);
    setNote(null);
    try {
      await work();
    } catch {
      setError(failure);
    } finally {
      setBusy(null);
    }
  };
  const refresh = () =>
    run(
      'refresh',
      async () => {
        const r = await signaturesApi.refresh(project.id);
        patchSignature(r.signature);
        if (r.project) patchProject(project.id, r.project);
      },
      'Não foi possível consultar o Assinafy. Tente de novo.',
    );
  const resend = (id: string, name: string) =>
    run(
      `resend-${id}`,
      async () => {
        await signaturesApi.resend(project.id, id);
        setNote(`Convite enviado de novo para ${name.split(' ')[0]}.`);
      },
      'Não foi possível reenviar. Tente de novo.',
    );
  const cancel = () =>
    run(
      'cancel',
      async () => {
        const r = await signaturesApi.cancel(project.id);
        patchSignature(r.signature);
        setConfirmCancel(false);
      },
      'Não foi possível cancelar. Tente de novo.',
    );
  const copy = async (url: string, name: string) => {
    await navigator.clipboard.writeText(url).catch(() => {});
    setNote(`Link de ${name.split(' ')[0]} copiado.`);
  };

  const open = signature.status === 'pending' || signature.status === 'signed';
  const done = signature.signers.filter((s) => s.signed_at).length;

  return (
    <div className="signing">
      <div className="signing-head">
        <span className="file-field-label">Assinaturas · Assinafy</span>
        <span className={`signing-status is-${signature.status}`}>
          {certifying
            ? 'Todos assinaram · certificando'
            : `${STATUS_TEXT[signature.status]}${signature.status === 'pending' ? ` · ${done} de ${signature.signers.length}` : ''}`}
        </span>
      </div>
      <ul className="signers">
        {signature.signers.map((s) => (
          <li key={s.id} className={`signer${s.signed_at ? ' is-signed' : ''}`}>
            <span className="signer-mark" aria-hidden="true">
              {s.signed_at ? <Icon name="check" size={14} /> : <Icon name="clock" size={14} />}
            </span>
            <span className="signer-text">
              <strong>{s.name}</strong>
              <span className="small muted">
                {s.email} · {s.signed_at ? `assinou em ${when(s.signed_at)}` : 'ainda não assinou'}
              </span>
            </span>
            {!s.signed_at && signature.status === 'pending' && (
              <span className="signer-actions">
                <button type="button" className="link-btn" disabled={!!busy} onClick={() => resend(s.id, s.name)}>
                  {busy === `resend-${s.id}` ? 'Reenviando…' : 'Reenviar e-mail'}
                </button>
                {s.url && (
                  <>
                    <button type="button" className="link-btn" onClick={() => copy(s.url!, s.name)}>
                      Copiar link
                    </button>
                    <a
                      className="link-btn"
                      target="_blank"
                      rel="noopener noreferrer"
                      href={`https://wa.me/?text=${encodeURIComponent(
                        `Olá, ${s.name.split(' ')[0]}! Aqui é da Nove Arquitetura. Segue o link para assinar o contrato do projeto ${project.nome}:\n${s.url}`,
                      )}`}
                    >
                      WhatsApp
                    </a>
                  </>
                )}
              </span>
            )}
          </li>
        ))}
      </ul>
      {certifying && (
        <span className="small muted">
          {tries < 6
            ? 'O Assinafy está gerando o documento certificado. A cópia assinada aparece aqui em instantes.'
            : 'O Assinafy ainda está gerando o documento certificado. Clique em Atualizar daqui a pouco.'}
        </span>
      )}
      {signature.status === 'signed' &&
        (signedCopy ? (
          <div className="file-field signed-copy">
            <span className="file-field-label">Contrato assinado</span>
            <div className="file-tile-area">
              <FileTile
                file={signedCopy}
                href={projectFileUrl(project.id, signedCopy.id)}
                meta={`${sizeLabel(signedCopy.size)} · certificado`}
              />
            </div>
          </div>
        ) : (
          <span className="small muted">A cópia assinada está sendo buscada no Assinafy. Clique em Atualizar.</span>
        ))}
      {signature.status === 'pending' && file && signature.file_id !== file.id && (
        <span className="small unsaved">
          O arquivo do contrato mudou depois do envio: quem assina vê o arquivo enviado.
        </span>
      )}
      {!open && (
        <span className="small">
          Para enviar de novo,{' '}
          <button type="button" className="link-btn" onClick={onBack}>
            volte à parte 1 (Envio)
          </button>
          .
        </span>
      )}
      {signature.status === 'pending' && (
        <div className="signing-foot">
          {confirmCancel ? (
            <span className="event-delete">
              <span className="small">Cancelar o envio? Quem não assinou não poderá mais assinar.</span>
              <button type="button" className="btn btn-outline btn-compact" onClick={() => setConfirmCancel(false)}>
                Não
              </button>
              <button type="button" className="btn btn-orange btn-compact" disabled={!!busy} onClick={cancel}>
                {busy === 'cancel' ? 'Cancelando…' : 'Cancelar envio'}
              </button>
            </span>
          ) : (
            <>
              <button type="button" className="link-danger" onClick={() => setConfirmCancel(true)}>
                Cancelar envio
              </button>
              <button type="button" className="btn btn-outline btn-compact" disabled={!!busy} onClick={refresh}>
                <Icon name="sync" size={14} />
                {busy === 'refresh' ? 'Consultando…' : 'Atualizar'}
              </button>
            </>
          )}
        </div>
      )}
      {note && <span className="small file-send-done">{note}</span>}
      {error && <span className="error small">{error}</span>}
    </div>
  );
}

/** How a plan date shows in the calendar ("Entrega do anteprojeto") */
const ownTitle = (stage: string, field: string, label: string) =>
  stageOf(stage)?.fields.find((f) => f.id === field)?.agenda?.title ?? `${label} · ${stageOf(stage)?.title}`;

/** Monday of a date's week */
const weekStart = (date: string) => addDays(date, -((new Date(`${date}T12:00:00Z`).getUTCDay() + 6) % 7));
const WEEKDAYS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
/** "qui 24/12" */
const weekdayDate = (date: string) =>
  `${WEEKDAYS[new Date(`${date}T12:00:00Z`).getUTCDay()]} ${date.slice(8, 10)}/${date.slice(5, 7)}`;

/** "do preliminar": how a stage is said after "depois" */
const OF_STAGE: Record<string, string> = {
  preliminar: 'do preliminar',
  anteprojeto: 'do anteprojeto',
  prefeitura: 'da aprovação',
  executivo: 'do executivo',
  obra: 'do início da obra',
};

const dayDiff = (from: string, to: string) =>
  Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 86_400_000);

/** "6 semanas depois do anteprojeto"; `short` when it is less than a week, or out of order */
function gapText(from: string, to: string, of: string): { text: string; short: boolean } {
  const days = dayDiff(from, to);
  if (days < 0) return { text: `Antes ${of}`, short: true };
  if (days === 0) return { text: `No mesmo dia ${of}`, short: true };
  if (days < 7) return { text: `Só ${days} ${days === 1 ? 'dia' : 'dias'} depois ${of}`, short: true };
  if (days < 14) return { text: `${days} dias depois ${of}`, short: false };
  return { text: `${Math.round(days / 7)} semanas depois ${of}`, short: false };
}

/** An item of a date's detail: when (time or week day), what, and whose */
interface Busyness {
  when: string;
  what: string;
  whose: string;
}
/** "Entrega do preliminar · Casa Lagoa" → what and whose */
const split = (text: string, when: string): Busyness => {
  const at = text.lastIndexOf(' · ');
  return at < 0 ? { when, what: text, whose: '' } : { when, what: text.slice(0, at), whose: text.slice(at + 3) };
};

/**
 * Step 3: the stages after the contract as a sequence, from the signature on. Each one's dates, the
 * time since the one before, and what else falls on that day or week; optional stages switched on or off
 */
export function ProjectPlan({
  project,
  plan,
  onChange,
}: {
  project: Project;
  plan: Plan;
  onChange: (plan: Plan) => void;
}) {
  const after = STAGES.slice(STAGES.findIndex((s) => s.id === 'contrato') + 1).filter(
    (s) => s.optional || PLAN_FIELDS.some((p) => p.stage === s.id),
  );
  const isOn = (stage: string) => {
    const optional = stageOf(stage)?.optional;
    return !optional || plan[optional];
  };
  // This plan's dates as they are being typed (the stages taken only)
  const shown = PLAN_FIELDS.filter((p) => isOn(p.stage)).map((p) => ({
    ...p,
    key: `${p.stage}.${p.field}`,
    date: plan.dates[`${p.stage}.${p.field}`] ?? '',
  }));
  const filled = shown
    .filter((p) => p.date)
    .map((p) => p.date)
    .sort();
  const from = filled.length ? weekStart(filled[0]) : todayHere();
  const to = filled.length ? addDays(weekStart(filled.at(-1)!), 6) : todayHere();
  // What else is on those days; this plan's own stored dates are left out (the typed ones count instead)
  const busy = useBusy(from, to, '').filter((b) => !shown.some((p) => b.key === `${project.id}.${p.key}`));
  // Which list is open under each date: the day's or the week's
  const [open, setOpen] = useState<Record<string, 'day' | 'week' | undefined>>({});
  // One list at a time, floating over what comes after; a click elsewhere or Esc closes it
  const toggle = (key: string, which: 'day' | 'week') => setOpen((o) => (o[key] === which ? {} : { [key]: which }));
  const anyOpen = Object.values(open).some(Boolean);
  useEffect(() => {
    if (!anyOpen) return;
    const outside = (e: MouseEvent) => {
      if (!(e.target as Element).closest?.('.seq-chips-wrap')) setOpen({});
    };
    // Esc closes only this (caught first, so the panel around stays open)
    const esc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      setOpen({});
    };
    document.addEventListener('mousedown', outside);
    document.addEventListener('keydown', esc, true);
    return () => {
      document.removeEventListener('mousedown', outside);
      document.removeEventListener('keydown', esc, true);
    };
  }, [anyOpen]);

  const signed = typeof project.dados.contrato?.assinado === 'string' ? project.dados.contrato.assinado : '';

  /** What falls on a date's day, and the other deliveries of its week */
  const around = (key: string, date: string) => {
    const day: Busyness[] = [
      // All-day ones first, then by start time
      ...busy
        .filter((b) => b.date === date)
        .sort((a, b) => (a.from ?? -1) - (b.from ?? -1))
        .map((b) => split(b.text, b.from !== undefined ? `${toHHMM(b.from)}–${toHHMM(b.to!)}` : 'Dia inteiro')),
      ...shown
        .filter((p) => p.key !== key && p.date === date)
        .map((p) => ({ when: 'Dia inteiro', what: ownTitle(p.stage, p.field, p.label), whose: 'este projeto' })),
    ];
    const start = weekStart(date);
    const end = addDays(start, 6);
    const inWeek = (d: string) => d >= start && d <= end && d !== date;
    const week = [
      ...busy.filter((b) => b.kind === 'entrega' && inWeek(b.date)).map((b) => ({ date: b.date, text: b.text })),
      ...shown
        .filter((p) => p.key !== key && p.date && inWeek(p.date))
        .map((p) => ({ date: p.date, text: `${ownTitle(p.stage, p.field, p.label)} · este projeto` })),
    ]
      .sort((a, b) => a.date.localeCompare(b.date))
      .map((w) => split(w.text, weekdayDate(w.date)));
    return { day, week };
  };

  const dateRow = (key: string, label: string) => {
    const value = plan.dates[key] ?? '';
    const { day, week } = value ? around(key, value) : { day: [], week: [] };
    const showing = open[key] === 'day' ? day : open[key] === 'week' ? week : null;
    return (
      <div key={key} className="seq-date">
        <label className="field seq-when">
          <span>{label}</span>
          <DateInput
            label={label}
            value={value}
            onChange={(v) => onChange({ ...plan, dates: { ...plan.dates, [key]: v } })}
          />
        </label>
        {value && (
          <div className="seq-chips-wrap">
            <div className="seq-chips">
              {day.length > 0 && (
                <button
                  type="button"
                  className={`seq-chip is-day${open[key] === 'day' ? ' is-open' : ''}`}
                  aria-expanded={open[key] === 'day'}
                  onClick={() => toggle(key, 'day')}
                >
                  {day.length} {day.length === 1 ? 'compromisso' : 'compromissos'} no dia
                  <Icon name="chevron" size={12} />
                </button>
              )}
              {week.length > 0 && (
                <button
                  type="button"
                  className={`seq-chip is-week${open[key] === 'week' ? ' is-open' : ''}`}
                  aria-expanded={open[key] === 'week'}
                  onClick={() => toggle(key, 'week')}
                >
                  {week.length} {week.length === 1 ? 'entrega' : 'entregas'} na semana
                  <Icon name="chevron" size={12} />
                </button>
              )}
              {!day.length && !week.length && <span className="seq-chip is-clear">Dia e semana livres</span>}
            </div>
            {showing && (
              <ul className={`seq-detail${open[key] === 'day' ? ' is-day' : ' is-week'}`}>
                {showing.map((b, i) => (
                  <li key={i}>
                    <span className="seq-detail-when">{b.when}</span>
                    <span>
                      {b.what}
                      {b.whose && <span className="muted"> · {b.whose}</span>}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>
    );
  };

  // The time since the point before: the signature, then each dated stage taken
  let previous = signed ? { date: signed, of: 'da assinatura' } : null;

  return (
    <div className="project-plan">
      <span className="file-field-label">Prazos e etapas do projeto</span>
      <span className="small muted">
        Ao salvar, as datas entram no Calendário (e no Google Agenda, se estiver conectado). Etapas que não fazem parte
        do projeto ficam fora da agenda.
      </span>
      <ol className="seq">
        <li className="seq-step">
          <span className="seq-rail">
            <span className={`seq-dot${signed ? ' is-start' : ' is-off'}`}>
              {signed ? <Icon name="check" size={14} /> : null}
            </span>
            <span className="seq-arrow" />
          </span>
          <span className="seq-start">
            {signed ? (
              <>
                <strong>Contrato assinado</strong> ·{' '}
                {`${signed.slice(8, 10)}/${signed.slice(5, 7)}/${signed.slice(0, 4)}`}
              </>
            ) : (
              <strong>Contrato ainda não assinado</strong>
            )}
          </span>
        </li>
        {after.map((s, i) => {
          const on = isOn(s.id);
          const fields = PLAN_FIELDS.filter((p) => p.stage === s.id);
          const firstDate = on ? fields.map((p) => plan.dates[`${p.stage}.${p.field}`] ?? '').find(Boolean) : '';
          const gap = firstDate && previous ? gapText(previous.date, firstDate, previous.of) : null;
          if (on && firstDate) {
            const lastDate = fields
              .map((p) => plan.dates[`${p.stage}.${p.field}`] ?? '')
              .filter(Boolean)
              .at(-1)!;
            previous = { date: lastDate, of: OF_STAGE[s.id] ?? `de ${s.title.toLowerCase()}` };
          }
          return (
            <li key={s.id} className={`seq-step${on ? '' : ' is-off'}`}>
              <span className="seq-rail">
                <span className={`seq-dot${on ? '' : ' is-off'}`}>{i + 1}</span>
                <span className={`seq-arrow${on ? '' : ' is-skip'}`} />
              </span>
              <div className="seq-body">
                {gap && <span className={`seq-gap${gap.short ? ' is-short' : ''}`}>{gap.text}</span>}
                <div className="seq-card">
                  <div className="seq-card-head">
                    <strong>{s.title}</strong>
                    {s.optional && (
                      <label className="check-field">
                        <input
                          type="checkbox"
                          checked={plan[s.optional]}
                          onChange={(e) => onChange({ ...plan, [s.optional!]: e.target.checked })}
                        />
                        Faz parte do projeto
                      </label>
                    )}
                  </div>
                  {on && fields.map((p) => dateRow(`${p.stage}.${p.field}`, p.label))}
                </div>
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

/**
 * Step 2, once signed: a new contract replaces this one (terms changed after everyone signed). The
 * current one is kept among the earlier contracts; the stage starts over with the same people.
 */
export function NewContract({ project, unsaved, onDone }: { project: Project; unsaved: boolean; onDone: () => void }) {
  const { patchProject, setVersions } = useSession();
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);

  const start = async () => {
    setBusy(true);
    setError(false);
    try {
      const r = await signaturesApi.newContract(project.id);
      patchProject(project.id, r.project);
      setVersions(project.id, r.versions);
      onDone();
    } catch {
      setError(true);
      setBusy(false);
    }
  };

  return (
    <div className="new-contract">
      {confirm ? (
        <>
          <span className="small">
            O contrato atual, assinado, fica guardado em "Contratos anteriores" e a etapa volta para o envio, com as
            mesmas pessoas. Continuar?
          </span>
          <span className="new-contract-actions">
            <button type="button" className="btn btn-outline btn-compact" onClick={() => setConfirm(false)}>
              Não
            </button>
            <button type="button" className="btn btn-orange btn-compact" disabled={busy} onClick={start}>
              {busy ? 'Preparando…' : 'Fazer novo contrato'}
            </button>
          </span>
        </>
      ) : (
        <>
          <button type="button" className="link-btn" disabled={unsaved} onClick={() => setConfirm(true)}>
            <Icon name="plus" size={14} />
            Novo contrato
          </button>
          <span className="small muted">
            {unsaved ? 'Salve as alterações antes.' : 'Se algum termo mudou depois das assinaturas.'}
          </span>
        </>
      )}
      {error && <span className="error small">Não foi possível. Tente de novo.</span>}
    </div>
  );
}

/** Step 1: the project's earlier contracts, to open */
export function EarlierContracts({ project }: { project: Project }) {
  const { versions } = useSession();
  const mine = versions.filter((v) => v.project_id === project.id);
  if (!mine.length) return null;
  const date = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;
  return (
    <div className="earlier-contracts">
      <span className="file-field-label">Contratos anteriores</span>
      {mine.map((v) => (
        <div key={v.id} className="file-tile-area">
          <div className="file-tile-group">
            <FileTile
              file={v.file}
              href={projectFileUrl(project.id, v.file.id)}
              meta={v.enviado ? `Enviado em ${date(v.enviado)}` : undefined}
            />
            {v.signed_file && (
              <FileTile
                file={v.signed_file}
                href={projectFileUrl(project.id, v.signed_file.id)}
                meta={v.assinado ? `Assinado em ${date(v.assinado)}` : 'Cópia assinada'}
              />
            )}
          </div>
          {v.envio === 'assinafy' && v.signers.length > 0 && (
            <span className="small muted">Assinaram: {v.signers.map((s) => s.name).join(', ')}</span>
          )}
        </div>
      ))}
    </div>
  );
}
