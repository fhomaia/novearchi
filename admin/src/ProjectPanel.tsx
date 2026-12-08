import { useEffect, useRef, useState, type DragEvent, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  api, ApiError, previewProjectEmail, projectFileUrl, removeProjectFile, sendProjectFile, uploadProjectFile, type EmailText,
  type Project, type ProjectChanges,
} from './api';
import { useSession } from './session';
import { FileTile } from './FileTile';
import { useAutosave } from './autosave';
import InviteBox from './Invite';
import { refreshInvites } from './invites';
import ProposalAnswer from './ProposalAnswer';
import ProjectBriefings from './ProjectBriefings';
import DateInput from './DateInput';
import { Icon } from './icons';
import Notes from './Notes';
import OriginPicker from './OriginPicker';
import AppointmentPicker from './AppointmentPicker';
import GuestsInput from './GuestsInput';
import {
  AssinafyStatus,
  ContractSend,
  EarlierContracts,
  NewContract,
  ProjectPlan,
  SignersEditor,
} from './ContractSigning';
import { filledRows, planOf, todayHere, rowProblems, rowsOf, sentText, startingRows, type Plan, type SignerRow } from './contract';
import { dateLong, maskPhone } from './format';
import { STAGES, appointmentComplete, daysInStage, daysLabel, goesThrough, stageTitle } from './projects';
import { callName, whatsappLink } from '../../src/briefing/contact';
import { whatsappInvite } from './status';
import { isFileRef, parseGuests, splitDateTime, stageOf, type FieldValue, type FileRef, type Stage, type StageField } from '../../src/projects/stages';

type Saving = 'idle' | 'saving' | 'saved' | 'error';

/**
 * Side panel of the board: the component of the stage the clicked card is in. The general data of
 * the project, its notes, a stage picker (for touch screens, where cards can't be dragged) and the
 * delete button wait folded at the bottom.
 */
export default function ProjectPanel({ project, onClose, leaving }: {
  project: Project;
  onClose: () => void;
  /** Closing: it slides out before going away */
  leaving?: boolean;
}) {
  const { patchProject } = useSession();
  const [problem, setProblem] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const stage = stageOf(project.etapa) ?? STAGES[0];
  // Stage whose fields are shown: the current one, unless another was picked to look at
  // A link may ask for a stage (?etapa=contrato, from the bell); otherwise the project's own
  const [params] = useSearchParams();
  const asked = stageOf(params.get('etapa') ?? '')?.id;
  const [viewingId, setViewingId] = useState(asked ?? stage.id);
  const viewing = stageOf(viewingId) ?? stage;
  const viewingIndex = STAGES.indexOf(viewing);
  // Going to a later stage (arrows, list) slides it in from the right, to an earlier one from the
  // left; opening another project just shows it
  const [slide, setSlide] = useState({ project: project.id, dir: '' });
  const goTo = (id: string) => {
    setSlide({ project: project.id, dir: STAGES.findIndex((s) => s.id === id) > viewingIndex ? ' from-right' : ' from-left' });
    setViewingId(id);
  };
  const slideDir = slide.project === project.id ? slide.dir : '';
  const currentIndex = STAGES.indexOf(stage);
  // Another card, or this one moved: back to its current stage (moved on by Avançar or the proposal's
  // answer, it slides in like the arrows)
  const lastStage = useRef({ project: project.id, etapa: project.etapa });
  useEffect(() => {
    const last = lastStage.current;
    if (last.project === project.id && last.etapa !== project.etapa) {
      const forward = STAGES.findIndex((s) => s.id === project.etapa) > STAGES.findIndex((s) => s.id === last.etapa);
      setSlide({ project: project.id, dir: forward ? ' from-right' : ' from-left' });
    }
    lastStage.current = { project: project.id, etapa: project.etapa };
    setViewingId(asked ?? project.etapa);
  }, [project.id, project.etapa, asked]);
  // Another stage shown: from its top
  const panelRef = useRef<HTMLElement>(null);
  useEffect(() => {
    panelRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  }, [project.id, viewingId]);
  const contactLink = whatsappLink(project.telefone);

  useEffect(() => {
    setConfirmDelete(false);
    setProblem(null);
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [project.id, onClose]);

  /** Saves a change and mirrors it in the board */
  const save = async (changes: ProjectChanges) => {
    const saved = await api.updateProject(project.id, changes);
    patchProject(project.id, saved);
    void refreshInvites();
    return saved;
  };

  const moveTo = async (id: string) => {
    const target = stageOf(id);
    if (!target || id === project.etapa) return;
    setProblem(null);
    try {
      await save({ etapa: id, ...(target.optional && !project[target.optional] ? { [target.optional]: true } : {}) });
    } catch {
      setProblem('Não foi possível mudar a etapa. Tente de novo.');
    }
  };

  const remove = async () => {
    setDeleting(true);
    try {
      await api.removeProject(project.id);
      patchProject(project.id, null);
      onClose();
    } catch {
      setDeleting(false);
      setConfirmDelete(false);
      setProblem('Não foi possível apagar. Tente de novo.');
    }
  };

  return (
    <aside ref={panelRef} className={`project-panel${leaving ? ' is-leaving' : ''}`} aria-label={`Projeto ${project.nome}`}>
      <div className="project-panel-top">
        <div className="stage-nav" role="group" aria-label="Ver outra etapa">
          <button
            type="button"
            className="icon-btn"
            aria-label="Etapa anterior"
            disabled={viewingIndex === 0}
            onClick={() => goTo(STAGES[viewingIndex - 1].id)}
          >
            <Icon name="back" size={16} />
          </button>
          <select
            className="field-select stage-nav-select"
            aria-label="Etapa exibida"
            value={viewing.id}
            onChange={(e) => goTo(e.target.value)}
          >
            {STAGES.map((s, i) => (
              <option key={s.id} value={s.id}>
                {i + 1}. {s.title}
                {s.id === stage.id ? ' (atual)' : project.dados[s.id] ? ' ·' : ''}
              </option>
            ))}
          </select>
          <button
            type="button"
            className="icon-btn"
            aria-label="Próxima etapa"
            disabled={viewingIndex === STAGES.length - 1}
            onClick={() => goTo(STAGES[viewingIndex + 1].id)}
          >
            <Icon name="arrow" size={16} />
          </button>
        </div>
        <button type="button" className="icon-btn" aria-label="Fechar" onClick={onClose}>
          <Icon name="close" size={18} />
        </button>
      </div>
      <header className="project-panel-head">
        <h2>{project.nome}</h2>
        <p className="muted small">
          {project.cliente && `${project.cliente} · `}em {stage.title} {daysLabel(daysInStage(project))}
        </p>
      </header>
      {(contactLink || project.email) && (
        <div className="project-panel-contact">
          {contactLink && (
            <a href={contactLink} target="_blank" rel="noreferrer" className="chip">
              <Icon name="phone" size={14} />
              WhatsApp
            </a>
          )}
          {project.email && (
            <a href={`mailto:${project.email}`} className="chip">
              <Icon name="mail" size={14} />
              E-mail
            </a>
          )}
        </div>
      )}
      {problem && <p className="error small">{problem}</p>}

      {viewing.id !== stage.id && (
        <p className="stage-nav-note">
          {viewingIndex < currentIndex ? 'Etapa anterior' : 'Etapa seguinte'} à atual ({stage.title}).{' '}
          <button type="button" className="link-btn" onClick={() => goTo(stage.id)}>
            Voltar para a atual
          </button>
        </p>
      )}

      <div key={`${project.id}-${viewing.id}`} className={`stage-switch${slideDir}`}>
        <StagePanel
          project={project}
          stage={viewing}
          onSave={(values, extra) => save({ ...extra, dados: { ...extra?.dados, [viewing.id]: values } })}
        />
      </div>

      <details className="project-more" key={`more-${project.id}`}>
        <summary>Mais sobre o projeto</summary>
        <div className="project-more-body">
          <label className="field">
            <span>Etapa</span>
            <select className="field-select" value={project.etapa} onChange={(e) => moveTo(e.target.value)}>
              {STAGES.map((s) => (
                <option key={s.id} value={s.id}>
                  {stageTitle(s.id)}
                </option>
              ))}
            </select>
          </label>
          <ProjectForm key={project.id} project={project} onSave={save} />
          <Notes
            key={`notes-${project.id}`}
            initial={project.notes}
            onSave={(notes) => save({ notes })}
            placeholder="Combinados, pendências, próximos passos…"
          />
          <p className="muted small">
            Criado em {dateLong(project.created_at)}
            {project.updated_at && <> · atualizado em {dateLong(project.updated_at)}</>}
          </p>
          {confirmDelete ? (
            <div className="confirm" role="alertdialog" aria-label="Confirmar exclusão">
              <p>
                Apagar o projeto <strong>{project.nome}</strong>? Os dados de todas as etapas serão perdidos. Não dá
                para desfazer.
              </p>
              <div className="confirm-actions">
                <button type="button" className="btn btn-outline btn-compact" onClick={() => setConfirmDelete(false)}>
                  Cancelar
                </button>
                <button type="button" className="btn btn-danger btn-compact" disabled={deleting} onClick={remove}>
                  {deleting ? 'Apagando…' : 'Apagar'}
                </button>
              </div>
            </div>
          ) : (
            <button type="button" className="link-danger" onClick={() => setConfirmDelete(true)}>
              <Icon name="trash" size={16} />
              Apagar projeto
            </button>
          )}
        </div>
      </details>
    </aside>
  );
}

type Draft = Record<string, FieldValue | ''>;

const money = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** "120.000,50", "120000" or "R$ 1.200" as a number; null when it isn't one */
function parseMoney(text: string): number | null {
  let t = text.replace(/[R$\s]/g, '');
  if (!t) return null;
  t = t.includes(',') ? t.replace(/\./g, '').replace(',', '.') : t.replace(/\./g, '');
  const n = Number(t);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

/** The fields of one stage, saved together */
function StagePanel({ project, stage, onSave }: {
  project: Project;
  stage: Stage;
  /** The stage's values; `extra`, changes beyond it (the contract's plan: other stages' dates, optional stages) */
  onSave: (values: Record<string, FieldValue>, extra?: ProjectChanges) => Promise<unknown>;
}) {
  const { team, briefings } = useSession();
  const initial = (): Draft => {
    const values = project.dados[stage.id] ?? {};
    // Files are not part of the form: they are sent the moment they are picked
    return Object.fromEntries(
      stage.fields
        .filter((f) => f.type !== 'file')
        .map((f) => {
          const v = values[f.id];
          // Who signs: as rows to edit; when none were saved, the clients to start from
          if (f.type === 'signers') {
            const rows = rowsOf(v);
            return [
              f.id,
              JSON.stringify(
                rows.length
                  ? rows
                  : startingRows(
                      project,
                      team.map((m) => m.email),
                    ),
              ),
            ];
          }
          return [f.id, v === undefined || isFileRef(v) ? '' : f.type === 'money' ? money.format(Number(v)) : v];
        }),
    );
  };
  // The contract's stage: who signs, how it went, and the plan agreed (dates, optional stages)
  const contract = stage.fields.some((f) => f.sign);
  const signersField = stage.fields.find((f) => f.type === 'signers');
  const [plan, setPlan] = useState<Plan>(() => planOf(project));
  const [planBase, setPlanBase] = useState(() => JSON.stringify(planOf(project)));
  const [tried, setTried] = useState(false);
  const [draft, setDraft] = useState<Draft>(initial);
  const [baseline, setBaseline] = useState(() => JSON.stringify(initial()));
  const [state, setState] = useState<Saving>('idle');
  const [missing, setMissing] = useState<string[]>([]);
  const changed = JSON.stringify(draft) !== baseline || (contract && JSON.stringify(plan) !== planBase);
  // With steps (Proposta: booking, then the proposal), it opens on the first one not done yet
  // The email being written for a file of this stage: it takes the whole panel while open
  const [composing, setComposing] = useState<{ file: FileRef; send: NonNullable<StageField['send']> } | null>(null);
  const [sentNote, setSentNote] = useState<string | null>(null);
  // With steps, it opens on the first one not done yet (the last one when all are)
  // Levantamento's briefing part is done once a briefing of the project is answered
  const briefingAnswered = briefings.some((b) => b.project_id === project.id && b.answered_at);
  const [step, setStep] = useState(() => {
    if (!stage.steps) return 0;
    const open = stage.steps.findIndex((s) => !(s.briefing ? briefingAnswered : project.dados[stage.id]?.[s.doneWhen]));
    return open < 0 ? stage.steps.length - 1 : open;
  });

  // Values changed elsewhere (e.g. "Enviada em" set by sending the proposal) show up while nothing is being edited
  const stored = JSON.stringify(initial());
  useEffect(() => {
    if (changed) return;
    setDraft(JSON.parse(stored) as Draft);
    setBaseline(stored);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when the stored values change
  }, [stored]);

  const set = (field: StageField, value: FieldValue | '') => {
    // A new appointment (none saved before) starts with the client invited; they can be taken out
    const guestsField = stage.fields.find((g) => g.type === 'guests' && g.guestsOf === field.id);
    const before = String(JSON.parse(baseline)[field.id] ?? '');
    if (guestsField && project.email && value && !before) {
      setDraft((d) => (d[guestsField.id] || d[field.id] ? d : { ...d, [guestsField.id]: project.email.toLowerCase() }));
    }
    setDraft((d) => {
      const next = { ...d, [field.id]: value };
      // Fields shown only for some values of this one are emptied when it leaves them
      for (const f of stage.fields) {
        if (f.showWhen?.field === field.id && !f.showWhen.values.includes(String(value))) next[f.id] = '';
      }
      return next;
    });
    setMissing((m) => m.filter((id) => id !== field.id));
    setState('idle');
  };

  const rows: SignerRow[] = signersField ? rowsOf(draft[signersField.id]) : [];
  const setRows = (next: SignerRow[]) => {
    if (!signersField) return;
    setDraft((d) => ({ ...d, [signersField.id]: JSON.stringify(next) }));
    setState('idle');
  };

  /** The contract's plan as changes to other stages and to the optional stages' flags */
  const planChanges = (): ProjectChanges | undefined => {
    if (!contract || JSON.stringify(plan) === planBase) return undefined;
    const base = JSON.parse(planBase) as Plan;
    const dados: Record<string, Record<string, FieldValue>> = {};
    for (const [key, value] of Object.entries(plan.dates)) {
      if (value === base.dates[key]) continue;
      const [s, f] = key.split('.');
      // A stage is saved whole: what it had (files stay on their own), with this date
      const current =
        dados[s] ?? Object.fromEntries(Object.entries(project.dados[s] ?? {}).filter(([, v]) => !isFileRef(v)));
      if (value) current[f] = value;
      else delete current[f];
      dados[s] = current;
    }
    return {
      dados,
      ...(plan.aprovacao !== base.aprovacao ? { aprovacao: plan.aprovacao } : {}),
      ...(plan.obra !== base.obra ? { obra: plan.obra } : {}),
    };
  };

  /** Saves the stage as it is; false when something must be fixed first */
  const saveNow = async ({
    signers = true,
    set,
    extra,
    auto = false,
  }: {
    signers?: boolean;
    /** Saved by itself: what can't be saved yet (an appointment half typed, who signs half filled) stays as saved */
    auto?: boolean;
    /** Values put in the stage as it is saved (the proposal's answer) */
    set?: Record<string, FieldValue | ''>;
    /** Changes beyond the stage saved with it (moving the project) */
    extra?: ProjectChanges;
  } = {}): Promise<boolean> => {
    const values: Record<string, FieldValue> = {};
    const current: Draft = set ? { ...draft, ...set } : draft;
    // A date and time needs both, or neither
    const incomplete = stage.fields.filter((f) => f.type === 'datetime' && !appointmentComplete(String(current[f.id] ?? '')));
    if (incomplete.length) setMissing(incomplete.map((f) => f.id));
    if (incomplete.length && !auto) return false;
    const halfTyped = new Set(incomplete.map((f) => f.id));
    const saved = project.dados[stage.id] ?? {};
    // Sending by the platform leaves who signs (Assinafy's) as it was saved
    const signersWrong = !!signersField && rowProblems(rows).some((p) => p.name || p.email || p.cpf);
    const keepSigners = (!signers || auto) && signersWrong;
    if (signers && !auto && signersWrong) {
      setTried(true);
      setStep(0);
      setState('error');
      return false;
    }
    let wrong = false;
    for (const f of stage.fields) {
      if (f.type === 'file') continue;
      // The proposal's answer goes as saved (moving the project back undoes it), unless set by this save
      if (stage.id === 'proposta' && (f.id === 'resultado' || f.id === 'respondida') && !(set && f.id in set)) {
        if (saved[f.id] !== undefined) values[f.id] = saved[f.id];
        continue;
      }
      if (halfTyped.has(f.id)) {
        if (saved[f.id] !== undefined) values[f.id] = saved[f.id];
        continue;
      }
      const v = current[f.id];
      if (v === '' || v === false || v === 'T') continue;
      if (f.type === 'money') {
        const n = parseMoney(String(v));
        if (n === null) {
          if (!auto) {
            setState('error');
            return false;
          }
          wrong = true;
          if (typeof saved[f.id] === 'number') values[f.id] = saved[f.id];
          continue;
        }
        values[f.id] = n;
      } else if (f.type === 'number') values[f.id] = Number(v);
      else if (f.type === 'signers') {
        if (keepSigners) {
          const saved = project.dados[stage.id]?.[f.id];
          if (saved !== undefined) values[f.id] = saved;
          continue;
        }
        const people = filledRows(rows);
        if (people.length) values[f.id] = JSON.stringify(people.map((r) => ({ ...r, cpf: r.cpf.replace(/\D/g, '') })));
      } else values[f.id] = v;
    }
    setState('saving');
    try {
      const planDiff = planChanges();
      await onSave(values, extra ? { ...planDiff, ...extra } : planDiff);
      if (set) setDraft(current);
      setBaseline(JSON.stringify(current));
      setPlanBase(JSON.stringify(plan));
      setState(wrong ? 'error' : 'saved');
      return !wrong && !halfTyped.size;
    } catch {
      setState('error');
      return false;
    }
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    void flush();
  };
  // Saved by itself a moment after each change, and on the way out
  const flush = useAutosave(JSON.stringify([draft, plan]), changed, () => saveNow({ auto: true }));

  // On the project's current stage, the next one it goes through (Proposta moves on by its answer instead)
  const next =
    stage.id === project.etapa && stage.id !== 'proposta'
      ? STAGES.slice(STAGES.indexOf(stage) + 1).find((s) => goesThrough(project, s))
      : undefined;

  const steps = stage.steps;
  // Which side the step's content slides in from: the right when going forward, the left back.
  // Worked out once per change, so later renders don't replay it
  const slide = useRef({ step, dir: '' });
  if (slide.current.step !== step) slide.current = { step, dir: step > slide.current.step ? ' from-right' : ' from-left' };
  const signField = stage.fields.find((f) => f.sign);
  const contractFileValue = signField ? project.dados[stage.id]?.[signField.id] : undefined;
  const contractFile = isFileRef(contractFileValue) ? contractFileValue : null;
  const contractSend = signField?.send;
  const shownFields = steps ? stage.fields.filter((f) => steps[step].fields.includes(f.id)) : stage.fields;
  // Appointments of the other steps, shown read-only above this one's fields
  const elsewhere = steps && !steps[step].briefing
    ? stage.fields.filter((f) => f.type === 'datetime' && f.agenda && !steps[step].fields.includes(f.id))
    : [];

  if (composing) {
    return (
      <div className="stage-panel">
        <EmailComposer
          project={project}
          file={composing.file}
          send={composing.send}
          onClose={() => setComposing(null)}
          onSent={(note) => {
            setComposing(null);
            setSentNote(note);
            if (contract) setStep(1);
          }}
        />
      </div>
    );
  }

  return (
    <form className="stage-panel" onSubmit={submit}>
      {steps && (
        <div className="stage-steps" role="tablist" aria-label={`Partes de ${stage.title}`}>
          {steps.map((s, i) => {
            const done = s.briefing ? briefingAnswered : !!draft[s.doneWhen];
            return (
              <button
                key={s.title}
                type="button"
                role="tab"
                aria-selected={step === i}
                className={`stage-step${step === i ? ' is-on' : ''}${done ? ' is-done' : ''}`}
                onClick={() => setStep(i)}
              >
                <span className={`stage-step-number${done ? ' is-done' : ''}`}>
                  {done ? <Icon name="check" size={12} /> : i + 1}
                </span>
                {s.title}
              </button>
            );
          })}
        </div>
      )}
      {/* The step's content, sliding in from the side it was asked from */}
      <div key={step} className={`stage-step-content${slide.current.dir}`}>
      {elsewhere.map((f) => {
        const where = steps!.findIndex((s) => s.fields.includes(f.id));
        const text = appointmentText(String(draft[f.id] ?? ''));
        const invited = String(draft[`${f.id}_convidados`] ?? '').split(',').filter(Boolean).length;
        return (
          <div key={f.id} className="appointment-summary">
            <Icon name="calendar" size={16} />
            <span>
              <span className="small muted">{f.label}</span>
              <strong>{text ?? 'Ainda não agendada'}</strong>
              {text && invited > 0 && (
                <span className="small muted">
                  {invited} {invited === 1 ? 'convidado' : 'convidados'}
                </span>
              )}
            </span>
            <button type="button" className="link-btn" onClick={() => setStep(where)}>
              {text ? 'Alterar' : 'Agendar'}
            </button>
          </div>
        );
      })}
      {contract && step === 1 && (
        <>
          <div className="appointment-summary is-info">
            <Icon name="send" size={16} />
            <span>
              <span className="small muted">Contrato</span>
              <strong>{sentText(String(draft.envio ?? ''), String(draft.enviado ?? '')) ?? 'Ainda não enviado'}</strong>
            </span>
            <button type="button" className="link-btn" onClick={() => setStep(0)}>
              {draft.enviado ? 'Ver envio' : 'Enviar'}
            </button>
          </div>
          {draft.envio === 'assinafy' ? (
            <AssinafyStatus project={project} file={contractFile} onBack={() => setStep(0)} />
          ) : (
            draft.enviado &&
            !draft.assinado && (
              <span className="small muted manual-hint">
                Quando o contrato voltar assinado, anexe a cópia em "Contrato assinado": o dia de hoje entra em
                "Assinado em", e dá para mudar.
              </span>
            )
          )}
          {contractFile && project.dados[stage.id]?.[signField!.sign!.dateField] && (
            <NewContract project={project} unsaved={changed} onDone={() => setStep(0)} />
          )}
        </>
      )}
      {steps?.[step].briefing && <ProjectBriefings project={project} />}
      {stage.id === 'levantamento' && !steps?.[step].briefing && project.endereco && (
        <div className="site-address">
          <Icon name="pin" size={18} />
          <span>{project.endereco}</span>
          <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(project.endereco)}`} target="_blank" rel="noreferrer">
            Abrir no mapa
          </a>
        </div>
      )}
      <div className={`stage-fields${contract && step === 2 ? ' is-flow' : ''}`}>
        {shownFields.map((f) =>
          // Guests show inside their appointment; fields the system keeps aren't shown
          // Who signs goes inside the Assinafy option
          f.type === 'guests' ||
          f.type === 'signers' ||
          f.hidden ||
          (f.showWhen && !f.showWhen.values.includes(String(draft[f.showWhen.field] ?? ''))) ? null : f.type ===
            'file' ? (
            <FileField
              key={f.id}
              project={project}
              stage={stage}
              field={f}
              sentNote={sentNote}
              onCompose={(file) => {
                setSentNote(null);
                if (f.send) setComposing({ file, send: f.send });
              }}
              noSend={contract}
            />
          ) : (
            f.type === 'datetime' ? (
              <div key={f.id} className="appointment-block">
              <AppointmentPicker
                key={f.id}
                label={f.label}
                value={String(draft[f.id] ?? '')}
                missing={missing.includes(f.id)}
                pending={String(draft[f.id] ?? '') !== String(JSON.parse(baseline)[f.id] ?? '')}
                onChange={(v) => set(f, v)}
                skip={`${project.id}.${stage.id}.${f.id}`}
              />
              {stage.fields
                .filter((g) => g.type === 'guests' && g.guestsOf === f.id)
                .map((g) => (
                  <GuestsInput
                    key={g.id}
                    value={String(draft[g.id] ?? '')}
                    onChange={(v) => set(g, v)}
                    suggest={project.email ? { name: callName(project.cliente), email: project.email } : undefined}
                  />
                ))}
              {f.agenda &&
                stage.fields
                  .filter((g) => g.type === 'guests' && g.guestsOf === f.id)
                  .map((g) => (
                    <InviteBox
                      key={`invite-${g.id}`}
                      owner={project.id}
                      slot={`${stage.id}.${f.id}`}
                      guests={parseGuests(draft[g.id])}
                      ready={!!draft[f.id] && appointmentComplete(String(draft[f.id]))}
                      before={async () => {
                        await flush();
                        return saveNow();
                      }}
                    />
                  ))}
              </div>
            ) : (
              <FieldInput key={f.id} field={f} value={draft[f.id]} onChange={(v) => set(f, v)} />
            )
          ),
        )}
      </div>

      {contract && step === 0 && (
        <ContractSend
          project={project}
          file={contractFile}
          rows={rows}
          save={saveNow}
          onSent={() => setStep(1)}
          signers={signersField && <SignersEditor rows={rows} onChange={setRows} tried={tried} />}
          manual={
            contractFile &&
            contractSend && (
              <SendFile
                project={project}
                file={contractFile}
                send={contractSend}
                sentNote={sentNote}
                label={null}
                before={() => saveNow({ signers: false })}
                onSent={() => setStep(1)}
                onCompose={(file) => {
                  setSentNote(null);
                  setComposing({ file, send: contractSend });
                }}
              />
            )
          }
        />
      )}
      {stage.id === 'proposta' && step === (stage.steps?.length ?? 1) - 1 && (
        <ProposalAnswer
          answer={String(draft.resultado ?? '')}
          answeredOn={String(draft.respondida ?? '')}
          onAnswer={async (answer, to) => {
            await flush();
            return saveNow({
              set: { resultado: answer, respondida: answer ? todayHere() : '' },
              extra: { etapa: to },
            });
          }}
        />
      )}
      {contract && step === 0 && <EarlierContracts project={project} />}
      {contract && step === 2 && (
        <ProjectPlan
          project={project}
          plan={plan}
          onChange={(p) => {
            setPlan(p);
            setState('idle');
          }}
        />
      )}

      </div>
      <div className="notes-foot">
        <span className="status-line" role="status">
          {state === 'saving' && 'Salvando…'}
          {state === 'saved' && !changed && (
            <>
              <Icon name="check" size={14} /> Salvo
            </>
          )}
          {state === 'error' && <span className="error">Não foi possível salvar tudo: confira os valores.</span>}
        </span>
        {next && (
          <button
            type="button"
            className="btn btn-blue btn-compact"
            disabled={state === 'saving'}
            onClick={async () => {
              await flush();
              await saveNow({ extra: { etapa: next.id } });
            }}
          >
            Avançar para {next.title}
            <Icon name="arrow" size={16} />
          </button>
        )}
      </div>
    </form>
  );
}

/** "Quinta-feira, 10 de dezembro, das 15:30 às 16:30" for an appointment value; null when empty */
function appointmentText(value: string): string | null {
  const { date, time, end } = splitDateTime(value);
  if (!date) return null;
  const day = new Date(`${date}T12:00`).toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });
  const text = `${day}${time && end ? `, das ${time} às ${end}` : time ? `, às ${time}` : ''}`;
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function FieldInput({ field, value, onChange }: {
  field: StageField;
  value: FieldValue | '' | undefined;
  onChange: (value: FieldValue | '') => void;
}) {
  if (field.type === 'check') {
    return (
      <label className="check-field">
        <input type="checkbox" checked={value === true} onChange={(e) => onChange(e.target.checked)} />
        {field.label}
      </label>
    );
  }
  const text = value === undefined || value === true || value === false ? '' : String(value);
  return (
    <label className="field">
      <span>{field.label}</span>
      {field.type === 'select' ? (
        <select className="field-select" value={text} onChange={(e) => onChange(e.target.value)}>
          <option value="">—</option>
          {field.options?.map((o) => (
            <option key={o} value={o}>
              {o}
            </option>
          ))}
        </select>
      ) : field.type === 'money' ? (
        <span className="money-input">
          <span aria-hidden="true">R$</span>
          <input
            inputMode="decimal"
            value={text}
            placeholder="0,00"
            onChange={(e) => onChange(e.target.value)}
            onBlur={() => {
              const n = parseMoney(text);
              if (n !== null) onChange(money.format(n));
            }}
          />
        </span>
      ) : field.type === 'date' ? (
        <DateInput label={field.label} value={text} onChange={onChange} />
      ) : (
        <input
          type={field.type === 'number' ? 'number' : 'text'}
          min={field.type === 'number' ? 0 : undefined}
          step={field.type === 'number' ? 1 : undefined}
          maxLength={field.type === 'text' ? 500 : undefined}
          value={text}
          onChange={(e) => onChange(e.target.value)}
        />
      )}
    </label>
  );
}

/** General data of the project: name, client, contact, address, optional stages */
function ProjectForm({ project, onSave }: { project: Project; onSave: (c: ProjectChanges) => Promise<unknown> }) {
  const pick = (p: Project) => ({
    nome: p.nome,
    cliente: p.cliente,
    telefone: p.telefone,
    email: p.email,
    endereco: p.endereco,
    origem: p.origem,
    origem_detalhe: p.origem_detalhe,
    aprovacao: p.aprovacao,
    obra: p.obra,
  });
  const [form, setForm] = useState(() => pick(project));
  // What was last saved (the server may tidy it: compared with what was sent, not with what came back)
  const [base, setBase] = useState(() => JSON.stringify(pick(project)));
  const [state, setState] = useState<Saving>('idle');
  const changed = JSON.stringify(form) !== base;

  const set = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) => {
    setForm((f) => ({ ...f, [key]: value }));
    setState('idle');
  };

  const save = async () => {
    const sent = form;
    // A project needs a name: nothing is saved while it is empty
    if (!sent.nome.trim()) return;
    setState('saving');
    try {
      await onSave(sent);
      setBase(JSON.stringify(sent));
      setState('saved');
    } catch {
      setState('error');
    }
  };
  const flush = useAutosave(JSON.stringify(form), changed, save);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    void flush();
  };

  return (
    <form className="contact-form" onSubmit={submit}>
      <label className="field">
        <span>Nome do projeto</span>
        <input value={form.nome} onChange={(e) => set('nome', e.target.value)} maxLength={200} required />
      </label>
      <label className="field">
        <span>Cliente</span>
        <input value={form.cliente} onChange={(e) => set('cliente', e.target.value)} maxLength={200} />
      </label>
      <label className="field">
        <span>Telefone / WhatsApp</span>
        <input type="tel" value={form.telefone} onChange={(e) => set('telefone', maskPhone(e.target.value))} maxLength={40} />
      </label>
      <label className="field">
        <span>E-mail</span>
        <input type="email" value={form.email} onChange={(e) => set('email', e.target.value)} maxLength={200} />
      </label>
      <label className="field">
        <span>Endereço da obra</span>
        <input value={form.endereco} onChange={(e) => set('endereco', e.target.value)} maxLength={200} />
      </label>
      <OriginPicker
        origem={form.origem}
        detalhe={form.origem_detalhe}
        onChange={(o, d) => {
          setForm((f) => ({ ...f, origem: o, origem_detalhe: d }));
          setState('idle');
        }}
      />
      <fieldset className="checks">
        <legend className="muted small">Etapas opcionais</legend>
        <label>
          <input type="checkbox" checked={form.aprovacao} onChange={(e) => set('aprovacao', e.target.checked)} />
          Precisa de aprovação na prefeitura
        </label>
        <label>
          <input type="checkbox" checked={form.obra} onChange={(e) => set('obra', e.target.checked)} />
          Terá acompanhamento de obra
        </label>
      </fieldset>
      <div className="notes-foot">
        <span className="status-line" role="status">
          {state === 'saving' && 'Salvando…'}
          {state === 'saved' && !changed && 'Salvo'}
          {!form.nome.trim() && <span className="error">Dê um nome ao projeto.</span>}
          {state === 'error' && <span className="error">Não foi possível salvar: confira o e-mail.</span>}
        </span>
      </div>
    </form>
  );
}

const MAX_FILE_MB = 25;

/** A file field: the attached file as a desktop icon (⋮ to replace or remove it), uploaded or removed right away */
function FileField({ project, stage, field, sentNote, onCompose, noSend }: {
  project: Project;
  stage: Stage;
  field: StageField;
  /** Said under the send buttons after the email went */
  sentNote: string | null;
  /** Opens the email editor in place of the stage's content */
  onCompose: (file: FileRef) => void;
  /** The send buttons show elsewhere (the contract's, after who signs) */
  noSend?: boolean;
}) {
  const { patchProject } = useSession();
  const value = project.dados[stage.id]?.[field.id];
  const file = isFileRef(value) ? value : null;
  const [busy, setBusy] = useState<'sending' | 'removing' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  // The ⋮ menu closes on a click outside it, or Esc
  useEffect(() => {
    if (!menuOpen) return;
    const outside = (e: MouseEvent) => {
      if (!menuRef.current?.contains(e.target as Node)) setMenuOpen(false);
    };
    // Esc closes only this (caught first, so the panel around stays open)
    const esc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      setMenuOpen(false);
    };
    document.addEventListener('mousedown', outside);
    document.addEventListener('keydown', esc, true);
    return () => {
      document.removeEventListener('mousedown', outside);
      document.removeEventListener('keydown', esc, true);
    };
  }, [menuOpen]);
  // A file is being dragged over the field
  const [over, setOver] = useState(false);

  /** Drag-and-drop handlers for the field: dropping a file sends it */
  const dropTarget = {
    onDragOver: (e: DragEvent) => {
      if (!e.dataTransfer.types.includes('Files') || busy) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
      setOver(true);
    },
    onDragLeave: (e: DragEvent) => {
      if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false);
    },
    onDrop: (e: DragEvent) => {
      if (!e.dataTransfer.types.includes('Files')) return;
      e.preventDefault();
      setOver(false);
      if (!busy) void send(e.dataTransfer.files[0]);
    },
  };

  const send = async (picked: File | undefined) => {
    if (!picked) return;
    if (picked.size > MAX_FILE_MB * 1024 * 1024) {
      setError(`O arquivo passa de ${MAX_FILE_MB} MB.`);
      return;
    }
    setBusy('sending');
    setError(null);
    try {
      patchProject(project.id, await uploadProjectFile(project.id, stage.id, field.id, picked));
    } catch (e) {
      setError(e instanceof ApiError && e.status === 413 ? `O arquivo passa de ${MAX_FILE_MB} MB.` : 'Não foi possível enviar. Tente de novo.');
    } finally {
      setBusy(null);
    }
  };

  const remove = async () => {
    if (!file) return;
    setBusy('removing');
    setError(null);
    try {
      patchProject(project.id, await removeProjectFile(project.id, file.id));
      setConfirmRemove(false);
    } catch {
      setError('Não foi possível remover. Tente de novo.');
    } finally {
      setBusy(null);
    }
  };

  const input = (
    <input
      type="file"
      className="sr-only"
      disabled={!!busy}
      onChange={(e) => {
        void send(e.target.files?.[0]);
        e.target.value = '';
      }}
    />
  );

  return (
    <div className="file-field">
      <span className="file-field-label">{field.label}</span>
      {file ? (
        <div className={`file-tile-area${over ? ' is-over' : ''}`} {...dropTarget}>
          <FileTile
            file={file}
            href={projectFileUrl(project.id, file.id)}
            meta={busy === 'sending' ? 'Enviando…' : undefined}
            menu={
              <div className="file-tile-menu" ref={menuRef}>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label="Opções do arquivo"
                  aria-haspopup="menu"
                  aria-expanded={menuOpen}
                  disabled={!!busy}
                  onClick={() => setMenuOpen((o) => !o)}
                >
                  <Icon name="dots" size={18} />
                </button>
                {menuOpen && (
                  <div className="menu-pop" role="menu">
                    <label role="menuitem" className="menu-item file-pick">
                      <input
                        type="file"
                        className="sr-only"
                        onChange={(e) => {
                          setMenuOpen(false);
                          void send(e.target.files?.[0]);
                          e.target.value = '';
                        }}
                      />
                      <Icon name="upload" size={15} />
                      Trocar arquivo
                    </label>
                    <button
                      type="button"
                      role="menuitem"
                      className="menu-item is-danger"
                      onClick={() => {
                        setMenuOpen(false);
                        setConfirmRemove(true);
                      }}
                    >
                      <Icon name="trash" size={15} />
                      Remover
                    </button>
                  </div>
                )}
              </div>
            }
          />
          {confirmRemove && (
            <div className="file-card-actions">
              <span className="small">Remover o arquivo?</span>
              <button type="button" className="btn btn-outline btn-compact" onClick={() => setConfirmRemove(false)}>
                Não
              </button>
              <button type="button" className="btn btn-danger btn-compact" disabled={!!busy} onClick={remove}>
                {busy === 'removing' ? 'Removendo…' : 'Remover'}
              </button>
            </div>
          )}
        </div>
      ) : (
        // The whole area opens the file picker, and takes a dropped file
        <label className={`dropzone${over ? ' is-over' : ''}${busy ? ' is-busy' : ''}`} {...dropTarget}>
          {input}
          <Icon name="upload" size={26} />
          {busy === 'sending' ? (
            <strong>Enviando…</strong>
          ) : (
            <>
              <strong>{over ? 'Solte para anexar' : 'Arraste o arquivo aqui ou clique para escolher'}</strong>
              <span className="muted small">PDF, Word, imagem… até {MAX_FILE_MB} MB</span>
            </>
          )}
        </label>
      )}
      {error && <span className="error small">{error}</span>}
      {field.send && !noSend && (
        <SendFile project={project} file={file} send={field.send} sentNote={sentNote} onCompose={onCompose} />
      )}
    </div>
  );
}

/** Sends the attached file to the client by email (attached) or WhatsApp (secret link in the message) */
function SendFile({ project, file, send, sentNote, onCompose, label = 'Enviar ao cliente', before, onSent }: {
  project: Project;
  /** Null until a file is attached: the buttons show, waiting for it */
  file: FileRef | null;
  send: NonNullable<StageField['send']>;
  sentNote: string | null;
  onCompose: (file: FileRef) => void;
  /** Above the buttons; null for none */
  label?: string | null;
  /** Runs first (saving the stage); false stops the sending */
  before?: () => Promise<boolean>;
  /** After it went by WhatsApp */
  onSent?: () => void;
}) {
  const { patchProject } = useSession();
  const [busy, setBusy] = useState<'whatsapp' | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const hasPhone = !!whatsappLink(project.telefone);
  const hasEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(project.email);
  const name = callName(project.cliente);
  // What still keeps each button off, said under them
  const missing = [
    !file && `anexe o arquivo ${send.what.replace(/^a /, 'da ').replace(/^o /, 'do ')}`,
    !hasEmail && !hasPhone && 'coloque o e-mail ou o telefone do cliente em "Mais sobre o projeto"',
  ].filter(Boolean);

  const byWhatsapp = async () => {
    if (!file) return;
    // Opened during the click, or the browser blocks it as a pop-up; filled in once the link exists
    const chat = window.open('', '_blank');
    setBusy('whatsapp');
    setError(null);
    try {
      if (before && !(await before())) throw new Error('not saved');
      const { project: saved, link } = await sendProjectFile(project.id, file.id, 'whatsapp');
      const message =
        `Olá${name ? `, ${name}` : ''}! Aqui é da Nove Arquitetura. Segue ${send.what} do projeto ${project.nome}:\n${link}`;
      const target = whatsappInvite(project.telefone, message)!;
      if (chat) chat.location.href = target;
      else window.location.href = target;
      patchProject(project.id, saved);
      setDone('WhatsApp aberto com a mensagem e o link. "Enviada em" ficou com a data de hoje.');
      onSent?.();
    } catch {
      chat?.close();
      setError('Não foi possível preparar o envio. Tente de novo.');
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="file-send">
      <div className="file-send-buttons">
        {label && <span className="file-field-label">{label}</span>}
        <button
          type="button"
          className="btn btn-blue btn-compact"
          disabled={!file || !hasEmail || !!busy}
          title={hasEmail ? undefined : 'Coloque o e-mail do cliente em "Mais sobre o projeto"'}
          onClick={async () => {
            setDone(null);
            if (!file || (before && !(await before()))) return;
            onCompose(file);
          }}
        >
          <Icon name="mail" size={14} />
          E-mail
        </button>
        <button
          type="button"
          className="btn btn-blue btn-compact"
          disabled={!file || !hasPhone || !!busy}
          title={hasPhone ? undefined : 'Coloque o telefone do cliente em "Mais sobre o projeto"'}
          onClick={byWhatsapp}
        >
          <Icon name="phone" size={14} />
          {busy === 'whatsapp' ? 'Abrindo…' : 'WhatsApp'}
        </button>
      </div>
      {missing.length > 0 && <span className="small muted">Para enviar, {missing.join(' e ')}.</span>}
      {file && missing.length === 0 && (!hasEmail || !hasPhone) && (
        <span className="small muted">
          Para enviar também por {hasEmail ? 'WhatsApp, coloque o telefone' : 'e-mail, coloque o e-mail'} do cliente em
          "Mais sobre o projeto".
        </span>
      )}
      {(done ?? sentNote) && <span className="small file-send-done">{done ?? sentNote}</span>}
      {error && <span className="error small">{error}</span>}
    </div>
  );
}

/**
 * The proposal email before it goes: subject, greeting and message to rewrite (starting from the
 * standard wording), and a preview of exactly what the client gets
 */
function EmailComposer({ project, file, send, onClose, onSent }: {
  project: Project;
  file: FileRef;
  send: NonNullable<StageField['send']>;
  onClose: () => void;
  /** After it went, with what to say under the send buttons */
  onSent: (note: string) => void;
}) {
  const { patchProject } = useSession();
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState(false);
  const [text, setText] = useState<EmailText | null>(null);
  const [tab, setTab] = useState<'escrever' | 'previa'>('escrever');
  const [preview, setPreview] = useState<{ subject: string; html: string; attachment: string; to: string } | null>(
    null,
  );
  const [failed, setFailed] = useState(false);

  // The standard wording to start from
  useEffect(() => {
    previewProjectEmail(project.id, file.id).then(
      (r) => {
        setText(r.defaults);
        setPreview(r);
      },
      () => setFailed(true),
    );
  }, [project.id, file.id]);

  // The preview follows the text, a moment after typing stops
  useEffect(() => {
    if (!text || tab !== 'previa') return;
    const timer = setTimeout(() => {
      previewProjectEmail(project.id, file.id, text).then(setPreview, () => setFailed(true));
    }, 300);
    return () => clearTimeout(timer);
  }, [text, tab, project.id, file.id]);

  const sendNow = async () => {
    if (!text) return;
    setSending(true);
    setSendError(false);
    try {
      const sent = await sendProjectFile(project.id, file.id, 'email', text);
      const saved = sent.project;
      patchProject(project.id, saved);
      onSent(`Enviado para ${(sent.to ?? [project.email]).join(', ')}. "Enviado em" ficou com a data de hoje.`);
    } catch {
      setSendError(true);
      setSending(false);
    }
  };

  const set = (key: keyof EmailText, value: string) => setText((t) => t && { ...t, [key]: value });
  const head = (
    <div className="composer-top">
      <button type="button" className="link-btn composer-back" onClick={onClose}>
        <Icon name="back" size={14} />
        Voltar
      </button>
      <span>
        <h3 className="composer-title">Enviar {send.what} por e-mail</h3>
        <span className="small muted">
          Para <strong>{preview?.to || project.email}</strong> · anexo {file.name}
        </span>
      </span>
    </div>
  );
  if (failed || !text) {
    return (
      <div className="composer">
        {head}
        {failed ? (
          <span className="error small">Não foi possível montar o e-mail. Tente de novo.</span>
        ) : (
          <span className="small muted">Preparando o e-mail…</span>
        )}
      </div>
    );
  }

  return (
    <div className="composer">
      {head}
      <div className="composer-head">
        <div className="segmented" role="tablist" aria-label="E-mail">
          <button type="button" role="tab" aria-selected={tab === 'escrever'} aria-pressed={tab === 'escrever'} onClick={() => setTab('escrever')}>
            Escrever
          </button>
          <button type="button" role="tab" aria-selected={tab === 'previa'} aria-pressed={tab === 'previa'} onClick={() => setTab('previa')}>
            Prévia
          </button>
        </div>
      </div>

      {tab === 'escrever' ? (
        <div className="composer-fields">
          <label className="field">
            <span>Assunto</span>
            <input value={text.subject} onChange={(e) => set('subject', e.target.value)} maxLength={200} />
          </label>
          <label className="field">
            <span>Saudação</span>
            <input value={text.hello} onChange={(e) => set('hello', e.target.value)} maxLength={200} />
          </label>
          <label className="field">
            <span>Mensagem</span>
            <textarea rows={6} value={text.message} onChange={(e) => set('message', e.target.value)} maxLength={5000} />
            <span className="field-hint">Linha em branco separa parágrafos. Embaixo vão o botão para abrir a proposta e o arquivo anexado.</span>
          </label>
        </div>
      ) : (
        <div className="composer-preview">
          {preview && (
            <>
              <span className="small">
                <strong>Assunto:</strong> {preview.subject}
              </span>
              <iframe title="Prévia do e-mail" sandbox="" srcDoc={preview.html} className="composer-frame" />
            </>
          )}
        </div>
      )}

      {sendError && <span className="error small">O e-mail não foi enviado. Tente de novo.</span>}
      <div className="composer-actions">
        <button type="button" className="btn btn-outline btn-compact" onClick={onClose}>
          Cancelar
        </button>
        <button type="button" className="btn btn-orange btn-compact" disabled={sending} onClick={sendNow}>
          <Icon name="send" size={14} />
          {sending ? 'Enviando…' : 'Enviar e-mail'}
        </button>
      </div>
    </div>
  );
}
