import { useEffect, useRef, useState, type FormEvent } from 'react';
import { events as eventsApi, type CalendarEvent } from './api';
import { useSession } from './session';
import { Icon } from './icons';
import AppointmentPicker from './AppointmentPicker';
import GuestsInput from './GuestsInput';
import { callName } from '../../src/briefing/contact';
import { parseGuests, splitDateTime, validWhen } from '../../src/projects/stages';
import { useAutosave } from './autosave';
import DateInput from './DateInput';
import InviteBox from './Invite';
import { refreshInvites } from './invites';

/**
 * Making or changing an event straight in the calendar: title, day and time (or the whole day),
 * place, the project it is about, notes. Saved by itself (a new one once it has a title and a day), it
 * goes to Google Calendar like the projects' ones; guests are emailed only by "Enviar convite".
 */
export default function EventPanel({ event, day, onClose }: {
  /** The event to change; null to make one */
  event: CalendarEvent | null;
  /** For a new one: the day clicked */
  day: string | null;
  onClose: () => void;
}) {
  const { projects, patchEvent, team } = useSession();
  const maker = event ? team.find((t) => t.email === event.created_by) : undefined;
  const initial = event?.quando ?? (day ? `${day}T/` : '');
  const [titulo, setTitulo] = useState(event?.titulo ?? '');
  const [allDay, setAllDay] = useState(!!event && !event.quando.includes('T'));
  const [quando, setQuando] = useState(initial);
  const [local, setLocal] = useState(event?.local ?? '');
  const [notas, setNotas] = useState(event?.notas ?? '');
  const [projectId, setProjectId] = useState(event?.project_id ?? '');
  const [convidados, setConvidados] = useState(event?.convidados ?? '');
  const linkedProject = projects.find((p) => p.id === projectId);
  const [state, setState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  // The event once made (a new one is made by the first save)
  const [savedId, setSavedId] = useState(event?.id ?? null);
  const gone = useRef(false);
  const [tried, setTried] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  // Another day clicked while the panel is open for a new event (not made yet): it moves there
  const made = !!savedId;
  useEffect(() => {
    if (!event && !made && day) setQuando((q) => `${day}${q.includes('T') ? q.slice(q.indexOf('T')) : 'T/'}`);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only a click on another day
  }, [day, event]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const date = splitDateTime(quando).date;
  const value = allDay ? date : quando;
  const ready = titulo.trim() !== '' && validWhen(value);

  const data = { titulo: titulo.trim(), quando: value, local, notas, convidados, project_id: projectId || null };
  const snapshot = JSON.stringify(data);
  const [base, setBase] = useState(() =>
    event
      ? JSON.stringify({
          titulo: event.titulo,
          quando: event.quando,
          local: event.local,
          notas: event.notas,
          convidados: event.convidados,
          project_id: event.project_id,
        })
      : '',
  );
  const idRef = useRef(savedId);

  const save = async () => {
    if (gone.current || !ready) return;
    const sent = snapshot;
    setState('saving');
    try {
      const id = idRef.current;
      const saved = id ? await eventsApi.update(id, JSON.parse(sent)) : await eventsApi.create(JSON.parse(sent));
      idRef.current = saved.id;
      setSavedId(saved.id);
      patchEvent(saved.id, saved);
      setBase(sent);
      setState('saved');
      void refreshInvites();
    } catch {
      setState('error');
    }
  };
  const flush = useAutosave(snapshot, ready && snapshot !== base, save);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setTried(true);
    void flush();
  };

  const remove = async () => {
    if (!savedId) return;
    setState('saving');
    try {
      gone.current = true;
      await eventsApi.remove(savedId);
      patchEvent(savedId, null);
      onClose();
    } catch {
      gone.current = false;
      setState('error');
    }
  };

  return (
    <form className="event-panel" onSubmit={submit} aria-label={event ? 'Editar evento' : 'Novo evento'}>
      <header className="event-panel-head">
        <span>
          <h2 className="side-title">{savedId ? 'Evento' : 'Novo evento'}</h2>
          {event && (
            <span className="small muted">Criado por {maker?.name ?? event.created_by.split('@')[0]}</span>
          )}
        </span>
        <button type="button" className="icon-btn" aria-label="Fechar" onClick={onClose}>
          <Icon name="close" size={16} />
        </button>
      </header>

      <label className="field">
        <span>Título</span>
        <input
          value={titulo}
          onChange={(e) => setTitulo(e.target.value)}
          maxLength={200}
          placeholder="Visita ao fornecedor de marcenaria"
          autoFocus={!event}
        />
        {tried && !titulo.trim() && <span className="error small">Dê um título ao evento.</span>}
      </label>

      <label className="check-field">
        <input type="checkbox" checked={allDay} onChange={(e) => setAllDay(e.target.checked)} />
        Dia inteiro
      </label>

      {allDay ? (
        <label className="field">
          <span>Dia</span>
          <DateInput label="Dia" value={date} onChange={(d) => setQuando(d ? `${d}T/` : '')} />
          {tried && !date && <span className="error small">Escolha o dia.</span>}
        </label>
      ) : (
        <AppointmentPicker
          label="Quando"
          value={quando}
          missing={tried && !validWhen(quando)}
          onChange={setQuando}
          skip={savedId ? `evento:${savedId}` : ''}
        />
      )}

      <label className="field">
        <span>Local</span>
        <input value={local} onChange={(e) => setLocal(e.target.value)} maxLength={200} placeholder="Opcional" />
      </label>

      <label className="field">
        <span>Projeto</span>
        <select className="field-select" value={projectId} onChange={(e) => setProjectId(e.target.value)}>
          <option value="">Nenhum</option>
          {[...projects]
            .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'))
            .map((p) => (
              <option key={p.id} value={p.id}>
                {p.nome}
              </option>
            ))}
        </select>
      </label>

      <GuestsInput
        value={convidados}
        onChange={setConvidados}
        suggest={linkedProject?.email ? { name: callName(linkedProject.cliente), email: linkedProject.email } : undefined}
      />

      {savedId && (
        <InviteBox
          owner={savedId}
          slot="evento"
          evento
          guests={parseGuests(convidados)}
          ready={ready}
          before={async () => {
            await flush();
            return ready;
          }}
        />
      )}

      <label className="field">
        <span>Observações</span>
        <textarea rows={3} value={notas} onChange={(e) => setNotas(e.target.value)} maxLength={5000} />
      </label>

      <p className="status-line small" role="status">
        {state === 'saving' && 'Salvando…'}
        {state === 'saved' && snapshot === base && 'Salvo'}
        {state === 'error' && <span className="error">Não foi possível salvar. Tente de novo.</span>}
        {!savedId && state !== 'error' && (
          <span className="muted">O evento é criado assim que tiver título e {allDay ? 'dia' : 'dia e horário'}.</span>
        )}
      </p>

      <div className="event-panel-foot">
        {savedId &&
          (confirmDelete ? (
            <span className="event-delete">
              <span className="small">Excluir o evento?</span>
              <button type="button" className="btn btn-outline btn-compact" onClick={() => setConfirmDelete(false)}>
                Não
              </button>
              <button type="button" className="btn btn-orange btn-compact" disabled={state === 'saving'} onClick={remove}>
                Excluir
              </button>
            </span>
          ) : (
            <button type="button" className="link-danger" onClick={() => setConfirmDelete(true)}>
              <Icon name="trash" size={14} />
              Excluir
            </button>
          ))}
        {!confirmDelete && (
          <button type="button" className="btn btn-outline btn-compact" onClick={onClose}>
            Fechar
          </button>
        )}
      </div>
    </form>
  );
}
