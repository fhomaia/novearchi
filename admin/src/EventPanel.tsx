import { useEffect, useState, type FormEvent } from 'react';
import { events as eventsApi, type CalendarEvent } from './api';
import { useSession } from './session';
import { Icon } from './icons';
import AppointmentPicker from './AppointmentPicker';
import GuestsInput from './GuestsInput';
import { callName } from '../../src/briefing/contact';
import { splitDateTime, validWhen } from '../../src/projects/stages';

/**
 * Making or changing an event straight in the calendar: title, day and time (or the whole day),
 * place, the project it is about, notes. Saved, it goes to Google Calendar like the projects' ones.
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
  const [state, setState] = useState<'idle' | 'saving' | 'error'>('idle');
  const [tried, setTried] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  // Another day clicked while the panel is open for a new event: it moves there
  useEffect(() => {
    if (!event && day) setQuando((q) => `${day}${q.includes('T') ? q.slice(q.indexOf('T')) : 'T/'}`);
  }, [day, event]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const date = splitDateTime(quando).date;
  const value = allDay ? date : quando;
  const ready = titulo.trim() !== '' && validWhen(value);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setTried(true);
    if (!ready) return;
    setState('saving');
    const data = { titulo: titulo.trim(), quando: value, local, notas, convidados, project_id: projectId || null };
    try {
      const saved = event ? await eventsApi.update(event.id, data) : await eventsApi.create(data);
      patchEvent(saved.id, saved);
      onClose();
    } catch {
      setState('error');
    }
  };

  const remove = async () => {
    if (!event) return;
    setState('saving');
    try {
      await eventsApi.remove(event.id);
      patchEvent(event.id, null);
      onClose();
    } catch {
      setState('error');
    }
  };

  return (
    <form className="event-panel" onSubmit={submit} aria-label={event ? 'Editar evento' : 'Novo evento'}>
      <header className="event-panel-head">
        <span>
          <h2 className="side-title">{event ? 'Evento' : 'Novo evento'}</h2>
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
          <input type="date" value={date} onChange={(e) => setQuando(e.target.value ? `${e.target.value}T/` : '')} />
          {tried && !date && <span className="error small">Escolha o dia.</span>}
        </label>
      ) : (
        <AppointmentPicker
          label="Quando"
          value={quando}
          missing={tried && !validWhen(quando)}
          onChange={setQuando}
          skip={event ? `evento:${event.id}` : ''}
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

      <label className="field">
        <span>Observações</span>
        <textarea rows={3} value={notas} onChange={(e) => setNotas(e.target.value)} maxLength={5000} />
      </label>

      {state === 'error' && <p className="error small">Não foi possível salvar. Tente de novo.</p>}

      <div className="event-panel-foot">
        {event &&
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
          <button type="submit" className="btn btn-orange btn-compact" disabled={state === 'saving'}>
            {state === 'saving' ? 'Salvando…' : event ? 'Salvar' : 'Criar evento'}
          </button>
        )}
      </div>
    </form>
  );
}
