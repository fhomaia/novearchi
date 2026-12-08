import { useEffect, useState, type DragEvent, type FormEvent } from 'react';
import {
  api, ApiError, previewProjectEmail, projectFileUrl, removeProjectFile, sendProjectFile, uploadProjectFile, type EmailText,
  type Project, type ProjectChanges,
} from './api';
import { useSession } from './session';
import { Icon } from './icons';
import Notes from './Notes';
import OriginPicker from './OriginPicker';
import AppointmentPicker from './AppointmentPicker';
import GuestsInput from './GuestsInput';
import { dateLong, maskPhone } from './format';
import { STAGES, appointmentComplete, daysInStage, daysLabel, sizeLabel, stageTitle } from './projects';
import { callName, whatsappLink } from '../../src/briefing/contact';
import { whatsappInvite } from './status';
import { isFileRef, splitDateTime, stageOf, type FieldValue, type FileRef, type Stage, type StageField } from '../../src/projects/stages';

type Saving = 'idle' | 'saving' | 'saved' | 'error';

/**
 * Side panel of the board: the component of the stage the clicked card is in. The general data of
 * the project, its notes, a stage picker (for touch screens, where cards can't be dragged) and the
 * delete button wait folded at the bottom.
 */
export default function ProjectPanel({ project, onClose }: { project: Project; onClose: () => void }) {
  const { patchProject } = useSession();
  const [problem, setProblem] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const stage = stageOf(project.etapa) ?? STAGES[0];
  // Stage whose fields are shown: the current one, unless another was picked to look at
  const [viewingId, setViewingId] = useState(stage.id);
  const viewing = stageOf(viewingId) ?? stage;
  const viewingIndex = STAGES.indexOf(viewing);
  const currentIndex = STAGES.indexOf(stage);
  // Another card, or this one moved: back to its current stage
  useEffect(() => setViewingId(project.etapa), [project.id, project.etapa]);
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
    <aside className="project-panel" aria-label={`Projeto ${project.nome}`}>
      <div className="project-panel-top">
        <div className="stage-nav" role="group" aria-label="Ver outra etapa">
          <button
            type="button"
            className="icon-btn"
            aria-label="Etapa anterior"
            disabled={viewingIndex === 0}
            onClick={() => setViewingId(STAGES[viewingIndex - 1].id)}
          >
            <Icon name="back" size={16} />
          </button>
          <select
            className="field-select stage-nav-select"
            aria-label="Etapa exibida"
            value={viewing.id}
            onChange={(e) => setViewingId(e.target.value)}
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
            onClick={() => setViewingId(STAGES[viewingIndex + 1].id)}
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
          <button type="button" className="link-btn" onClick={() => setViewingId(stage.id)}>
            Voltar para a atual
          </button>
        </p>
      )}

      <StagePanel
        key={`${project.id}-${viewing.id}`}
        project={project}
        stage={viewing}
        onSave={(values) => save({ dados: { [viewing.id]: values } })}
      />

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
  onSave: (values: Record<string, FieldValue>) => Promise<unknown>;
}) {
  const initial = (): Draft => {
    const values = project.dados[stage.id] ?? {};
    // Files are not part of the form: they are sent the moment they are picked
    return Object.fromEntries(
      stage.fields
        .filter((f) => f.type !== 'file')
        .map((f) => {
          const v = values[f.id];
          return [f.id, v === undefined || isFileRef(v) ? '' : f.type === 'money' ? money.format(Number(v)) : v];
        }),
    );
  };
  const [draft, setDraft] = useState<Draft>(initial);
  const [baseline, setBaseline] = useState(() => JSON.stringify(initial()));
  const [state, setState] = useState<Saving>('idle');
  const [missing, setMissing] = useState<string[]>([]);
  const changed = JSON.stringify(draft) !== baseline;
  // With steps (Proposta: booking, then the proposal), it opens on the first one not done yet
  // The email being written for a file of this stage: it takes the whole panel while open
  const [composing, setComposing] = useState<{ file: FileRef; send: NonNullable<StageField['send']> } | null>(null);
  const [sentNote, setSentNote] = useState<string | null>(null);
  const [step, setStep] = useState(() =>
    stage.steps && stage.fields.some((f) => f.agenda && stage.steps![0].fields.includes(f.id) && project.dados[stage.id]?.[f.id])
      ? 1
      : 0,
  );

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
    setDraft((d) => ({ ...d, [field.id]: value }));
    setMissing((m) => m.filter((id) => id !== field.id));
    setState('idle');
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const values: Record<string, FieldValue> = {};
    // A date and time needs both, or neither
    const incomplete = stage.fields.filter((f) => f.type === 'datetime' && !appointmentComplete(String(draft[f.id] ?? '')));
    if (incomplete.length) {
      setMissing(incomplete.map((f) => f.id));
      return;
    }
    for (const f of stage.fields) {
      if (f.type === 'file') continue;
      const v = draft[f.id];
      if (v === '' || v === false || v === 'T') continue;
      if (f.type === 'money') {
        const n = parseMoney(String(v));
        if (n === null) {
          setState('error');
          return;
        }
        values[f.id] = n;
      } else if (f.type === 'number') values[f.id] = Number(v);
      else values[f.id] = v;
    }
    setState('saving');
    try {
      await onSave(values);
      setBaseline(JSON.stringify(draft));
      setState('saved');
    } catch {
      setState('error');
    }
  };

  const steps = stage.steps;
  const shownFields = steps ? stage.fields.filter((f) => steps[step].fields.includes(f.id)) : stage.fields;
  // Appointments of the other steps, shown read-only above this one's fields
  const elsewhere = steps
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
            const done = s.fields.some((id) => stage.fields.find((f) => f.id === id)?.agenda && draft[id]);
            return (
              <button
                key={s.title}
                type="button"
                role="tab"
                aria-selected={step === i}
                className={`stage-step${step === i ? ' is-on' : ''}`}
                onClick={() => setStep(i)}
              >
                <span className="stage-step-number">{done ? <Icon name="check" size={12} /> : i + 1}</span>
                {s.title}
              </button>
            );
          })}
        </div>
      )}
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
      <div className="stage-fields">
        {shownFields.map((f) =>
          // Guests show inside their appointment
          f.type === 'guests' ? null : f.type === 'file' ? (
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
              </div>
            ) : (
              <FieldInput key={f.id} field={f} value={draft[f.id]} onChange={(v) => set(f, v)} />
            )
          ),
        )}
      </div>

      <div className="notes-foot">
        <span className="status-line" role="status">
          {state === 'saving' && 'Salvando…'}
          {state === 'saved' && !changed && 'Etapa salva.'}
          {state === 'idle' && changed && <span className="unsaved">Alterações não salvas: clique em Salvar{stage.fields.some((f) => f.agenda) ? ' para gravar e atualizar a agenda' : ''}.</span>}
          {state === 'error' && <span className="error">Confira os valores e tente de novo.</span>}
        </span>
        <button type="submit" className="btn btn-orange btn-compact" disabled={!changed || state === 'saving'}>
          Salvar
        </button>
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
      ) : (
        <input
          type={
            field.type === 'date' ? 'date' : field.type === 'number' ? 'number' : 'text'
          }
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
  const [state, setState] = useState<Saving>('idle');
  const changed = JSON.stringify(form) !== JSON.stringify(pick(project));

  const set = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) => {
    setForm((f) => ({ ...f, [key]: value }));
    setState('idle');
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setState('saving');
    try {
      await onSave(form);
      setState('saved');
    } catch {
      setState('error');
    }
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
          {state === 'saved' && !changed && 'Dados salvos.'}
          {state === 'error' && <span className="error">Confira o e-mail e tente de novo.</span>}
        </span>
        <button type="submit" className="btn btn-orange btn-compact" disabled={!changed || state === 'saving'}>
          Salvar
        </button>
      </div>
    </form>
  );
}

const MAX_FILE_MB = 25;

/** A file field: shows the attached file, and uploads or removes it right away (no Salvar needed) */
function FileField({ project, stage, field, sentNote, onCompose }: {
  project: Project;
  stage: Stage;
  field: StageField;
  /** Said under the send buttons after the email went */
  sentNote: string | null;
  /** Opens the email editor in place of the stage's content */
  onCompose: (file: FileRef) => void;
}) {
  const { patchProject } = useSession();
  const value = project.dados[stage.id]?.[field.id];
  const file = isFileRef(value) ? value : null;
  const [busy, setBusy] = useState<'sending' | 'removing' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmRemove, setConfirmRemove] = useState(false);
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
        <div className={`file-card${over ? ' is-over' : ''}`} {...dropTarget}>
          <a href={projectFileUrl(project.id, file.id)} target="_blank" rel="noreferrer" className="file-card-name">
            <Icon name="file" size={18} />
            <span>
              {file.name}
              <span className="muted small">
                {sizeLabel(file.size)} · anexado em {dateLong(file.at)}
              </span>
            </span>
          </a>
          {confirmRemove ? (
            <div className="file-card-actions">
              <span className="small">Remover o arquivo?</span>
              <button type="button" className="btn btn-outline btn-compact" onClick={() => setConfirmRemove(false)}>
                Não
              </button>
              <button type="button" className="btn btn-danger btn-compact" disabled={!!busy} onClick={remove}>
                {busy === 'removing' ? 'Removendo…' : 'Remover'}
              </button>
            </div>
          ) : (
            <div className="file-card-actions">
              <label className={`btn btn-outline btn-compact file-pick${busy ? ' is-busy' : ''}`}>
                {input}
                {busy === 'sending' ? 'Enviando…' : 'Trocar'}
              </label>
              <button type="button" className="link-danger" disabled={!!busy} onClick={() => setConfirmRemove(true)}>
                <Icon name="trash" size={14} />
                Remover
              </button>
              <span className="muted small file-hint">ou solte outro arquivo neste quadro para trocar</span>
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
      {field.send && <SendFile project={project} file={file} send={field.send} sentNote={sentNote} onCompose={onCompose} />}
    </div>
  );
}

/** Sends the attached file to the client by email (attached) or WhatsApp (secret link in the message) */
function SendFile({ project, file, send, sentNote, onCompose }: {
  project: Project;
  /** Null until a file is attached: the buttons show, waiting for it */
  file: FileRef | null;
  send: NonNullable<StageField['send']>;
  sentNote: string | null;
  onCompose: (file: FileRef) => void;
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
      const { project: saved, link } = await sendProjectFile(project.id, file.id, 'whatsapp');
      const message =
        `Olá${name ? `, ${name}` : ''}! Aqui é da Nove Arquitetura. Segue ${send.what} do projeto ${project.nome}:\n${link}`;
      const target = whatsappInvite(project.telefone, message)!;
      if (chat) chat.location.href = target;
      else window.location.href = target;
      patchProject(project.id, saved);
      setDone('WhatsApp aberto com a mensagem e o link. "Enviada em" ficou com a data de hoje.');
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
          <span className="file-field-label">Enviar ao cliente</span>
          <button
            type="button"
            className="btn btn-blue btn-compact"
            disabled={!file || !hasEmail || !!busy}
            title={hasEmail ? undefined : 'Coloque o e-mail do cliente em "Mais sobre o projeto"'}
            onClick={() => {
              setDone(null);
              if (file) onCompose(file);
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
  const [preview, setPreview] = useState<{ subject: string; html: string; attachment: string } | null>(null);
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
      const { project: saved } = await sendProjectFile(project.id, file.id, 'email', text);
      patchProject(project.id, saved);
      onSent(`Enviado para ${project.email}. "Enviada em" ficou com a data de hoje.`);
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
          Para <strong>{project.email}</strong> · anexo {file.name}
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
