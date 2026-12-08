import { useEffect, useMemo, useState } from 'react';
import { google, type GoogleStatus, type OuterEvent } from './api';
import { useSession } from './session';
import { Icon } from './icons';
import { appointmentsOf, splitDateTime } from '../../src/projects/stages';

/** Half-hour starts shown for the chosen day: early morning to late night, no office hours */
const FIRST_SLOT = 6 * 60;
const LAST_SLOT = 23 * 60 + 30;
const STEP = 30;
/** Durations offered; any other comes from typing the end time */
const DURATIONS = [30, 60, 90, 120, 180, 240];
/** Shortcuts look this far ahead, between these hours (only the shortcuts; any time can be picked) */
const SUGGEST_DAYS = 14;
const SUGGEST_FROM = 8 * 60;
const SUGGEST_TO = 20 * 60;
const SUGGESTIONS = 4;

const toMinutes = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
};
const toHHMM = (minutes: number) =>
  `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
const durationLabel = (minutes: number) =>
  minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)}h${minutes % 60 ? String(minutes % 60).padStart(2, '0') : ''}`;

/** Today and now in Brasília */
const nowHere = () => {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date());
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  return { date: `${get('year')}-${get('month')}-${get('day')}`, minutes: Number(get('hour')) * 60 + Number(get('minute')) };
};
const addDays = (date: string, days: number) => {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

/** What is missing in a half-filled appointment, said to the person */
const missingText = (value: string) => {
  const { date, time, end } = splitDateTime(value);
  if (!date) return 'Escolha o dia.';
  if (!time) return 'Escolha o horário.';
  if (!end) return 'Escolha a duração.';
  return 'O fim precisa ser depois do início.';
};

/** Something taking up time on a day: a project's appointment or an event of a shown Google calendar */
interface Busy {
  date: string;
  /** Minutes from midnight; absent for all-day ones */
  from?: number;
  to?: number;
  text: string;
}

// The Google side, asked once per stretch of days and kept for a minute
let statusOnce: Promise<GoogleStatus | null> | null = null;
const eventsCache = new Map<string, { at: number; events: Promise<OuterEvent[]> }>();
function googleEvents(from: string, to: string): Promise<OuterEvent[]> {
  statusOnce ??= google.status().catch(() => null);
  const key = `${from}/${to}`;
  const hit = eventsCache.get(key);
  if (hit && Date.now() - hit.at < 60_000) return hit.events;
  const events = statusOnce.then((s) => (s?.connected?.can_read ? google.events(from, to).catch(() => []) : []));
  eventsCache.set(key, { at: Date.now(), events });
  return events;
}

/**
 * Busy times between two days: the projects' appointments, the events made in the calendar and the
 * shown Google calendars, but the one being edited (`skip`: "project.stage.field" or "evento:<id>")
 */
function useBusy(from: string, to: string, skip: string) {
  const { projects, events } = useSession();
  const [outer, setOuter] = useState<OuterEvent[]>([]);
  useEffect(() => {
    let stale = false;
    googleEvents(from, to).then((events) => !stale && setOuter(events));
    return () => {
      stale = true;
    };
  }, [from, to]);

  return useMemo(() => {
    const busy: Busy[] = [];
    for (const a of projects.flatMap(appointmentsOf)) {
      if (a.date < from || a.date > to) continue;
      if (`${a.projectId}.${a.stage}.${a.field}` === skip) continue;
      const start = a.time ? toMinutes(a.time) : undefined;
      busy.push({
        date: a.date,
        ...(start !== undefined ? { from: start, to: a.end ? toMinutes(a.end) : start + 60 } : {}),
        text: `${a.title} · ${a.project}`,
      });
    }
    for (const e of events) {
      if (`evento:${e.id}` === skip) continue;
      const { date, time, end } = splitDateTime(e.quando);
      if (date < from || date > to) continue;
      busy.push({ date, ...(time ? { from: toMinutes(time), to: end ? toMinutes(end) : toMinutes(time) + 60 } : {}), text: e.titulo });
    }
    for (const e of outer) {
      if (e.time) {
        const start = toMinutes(e.time);
        busy.push({ date: e.date, from: start, to: e.end && e.end > e.time ? toMinutes(e.end) : start + 60, text: e.title });
      } else {
        for (let d = e.date; d <= (e.last ?? e.date); d = addDays(d, 1)) busy.push({ date: d, text: e.title });
      }
    }
    return busy;
  }, [projects, events, outer, from, to, skip]);
}

const overlapping = (busy: Busy[], date: string, from: number, to: number) =>
  busy.filter((b) => b.date === date && b.from !== undefined && b.from < to && b.to! > from);

const busyLabel = (b: Busy) => `${b.text}${b.from !== undefined ? ` (${toHHMM(b.from)}–${toHHMM(b.to!)})` : ''}`;

/**
 * Day, start and length of a meeting or visit. With a day chosen, its half hours show taken or free
 * (other appointments and the shown Google calendars); shortcuts offer the next free times.
 * The value is "YYYY-MM-DDTHH:MM/HH:MM", any part possibly still empty while filling in.
 */
export default function AppointmentPicker({ label, value, missing, pending, onChange, skip, legend = true }: {
  label: string;
  value: string;
  missing: boolean;
  /** Changed and not saved yet: says that "Salvar" puts it in the calendar */
  pending?: boolean;
  onChange: (value: string) => void;
  /** The appointment being edited, left out of the busy times ("project.stage.field" or "evento:<id>") */
  skip: string;
  /** Show the label as a heading (off when the form around already says it) */
  legend?: boolean;
}) {
  const { date, time, end } = splitDateTime(value);
  const [linked, setLinked] = useState(false);
  useEffect(() => {
    statusOnce ??= google.status().catch(() => null);
    statusOnce.then((s) => setLinked(!!s?.connected));
  }, []);
  const start = time ? toMinutes(time) : null;
  const given = start !== null && end ? toMinutes(end) - start : null;
  // The length picked before the start time, kept to apply once there is one
  const [length, setLength] = useState<number | null>(given && given > 0 ? given : null);
  const duration = given && given > 0 ? given : length;

  const put = (d: string, t: string, minutes: number | null) => {
    const e = t && minutes ? toHHMM(Math.min(toMinutes(t) + minutes, 23 * 60 + 59)) : '';
    onChange(d || t ? `${d}T${t}/${e}` : '');
  };
  const setEnd = (e: string) => onChange(`${date}T${time}/${e}`);

  const now = nowHere();
  const until = addDays(now.date, SUGGEST_DAYS);
  // The shortcuts' stretch, and the chosen day when it is outside it
  const windowFrom = date && date < now.date ? date : now.date;
  const windowTo = date && date > until ? date : until;
  const busy = useBusy(windowFrom, windowTo, skip);

  const length_ = duration ?? 60;
  const slots = date
    ? Array.from({ length: (LAST_SLOT - FIRST_SLOT) / STEP + 1 }, (_, i) => {
        const from = FIRST_SLOT + i * STEP;
        return { from, clash: overlapping(busy, date, from, from + length_) };
      })
    : [];
  const allDay = date ? busy.filter((b) => b.date === date && b.from === undefined) : [];
  const conflicts = date && start !== null && duration ? overlapping(busy, date, start, start + duration) : [];

  const suggestions = useMemo(() => {
    const found: { date: string; from: number }[] = [];
    // Spread out: at most two a day, a few hours apart (a morning and an afternoon, say)
    for (let d = now.date; d <= until && found.length < SUGGESTIONS; d = addDays(d, 1)) {
      let today = 0;
      let after = SUGGEST_FROM;
      for (let from = SUGGEST_FROM; from + length_ <= SUGGEST_TO && today < 2 && found.length < SUGGESTIONS; from += STEP) {
        if (from < after || (d === now.date && from < now.minutes + 60)) continue;
        if (overlapping(busy, d, from, from + length_).length) continue;
        found.push({ date: d, from });
        today += 1;
        after = from + Math.max(length_, 4 * 60);
      }
    }
    return found;
  }, [busy, length_, now.date, now.minutes, until]);

  const spelled = date
    ? new Date(`${date}T12:00`).toLocaleDateString('pt-BR', {
        weekday: 'long', day: 'numeric', month: 'long', year: date.slice(0, 4) === now.date.slice(0, 4) ? undefined : 'numeric',
      })
    : '';
  const shortDay = (d: string) =>
    d === now.date ? 'hoje' : d === addDays(now.date, 1) ? 'amanhã' : new Date(`${d}T12:00`).toLocaleDateString('pt-BR', { weekday: 'short', day: 'numeric' }).replace('.', '');

  return (
    <fieldset className={`field appointment${missing ? ' is-missing' : ''}`}>
      <legend className={legend ? undefined : 'visually-hidden'}>{label}</legend>

      <div className="datetime-inputs">
        <input type="date" aria-label={`${label}: dia`} value={date} onChange={(e) => put(e.target.value, time, duration)} />
        <input
          type="time"
          aria-label={`${label}: início`}
          value={time}
          step={300}
          onChange={(e) => put(date, e.target.value, duration)}
        />
        <span className="small muted">até</span>
        <input
          type="time"
          aria-label={`${label}: fim`}
          value={end}
          step={300}
          disabled={!time}
          onChange={(e) => {
            setEnd(e.target.value);
            if (time && e.target.value > time) setLength(toMinutes(e.target.value) - toMinutes(time));
          }}
        />
        {(date || time) && (
          <button
            type="button"
            className="icon-btn"
            aria-label={`Limpar ${label}`}
            onClick={() => {
              setLength(null);
              onChange('');
            }}
          >
            <Icon name="close" size={14} />
          </button>
        )}
      </div>

      <div className="appointment-row" role="group" aria-label="Duração">
        <span className="small muted">Duração</span>
        {DURATIONS.map((m) => (
          <button
            key={m}
            type="button"
            className={`chip chip-small${duration === m ? ' is-on' : ''}`}
            aria-pressed={duration === m}
            onClick={() => {
              setLength(m);
              if (time) put(date, time, m);
            }}
          >
            {durationLabel(m)}
          </button>
        ))}
      </div>

      {missing ? (
        <span className="error small">{missingText(value)}</span>
      ) : (
        spelled && (
          <span className="small datetime-spelled">
            {spelled}
            {time && end ? `, das ${time} às ${end}` : time ? `, às ${time}` : ''}
            {date < now.date && <strong className="datetime-past"> · essa data já passou</strong>}
          </span>
        )
      )}
      {pending && !missing && (
        <span className="small appointment-pending" role="status">
          {value === ''
            ? `Clique em Salvar para tirar da agenda${linked ? ' e do Google Agenda' : ''}.`
            : `Clique em Salvar para agendar${linked ? ' e enviar ao Google Agenda' : ''}.`}
        </span>
      )}
      {conflicts.length > 0 && (
        <span className="small appointment-conflict">Conflita com: {conflicts.map(busyLabel).join('; ')}</span>
      )}

      {!date && suggestions.length > 0 && (
        <div className="appointment-row">
          <span className="small muted">Próximos livres ({durationLabel(length_)})</span>
          {suggestions.map((s) => (
            <button
              key={`${s.date}-${s.from}`}
              type="button"
              className="chip chip-small"
              onClick={() => {
                setLength(length_);
                put(s.date, toHHMM(s.from), length_);
              }}
            >
              {shortDay(s.date)} {toHHMM(s.from)}
            </button>
          ))}
        </div>
      )}

      {date && (
        <div className="appointment-day">
          <span className="small muted">
            Horários de {shortDay(date)} para {durationLabel(length_)}: riscados estão ocupados
          </span>
          {allDay.length > 0 && (
            <span className="small appointment-allday">Dia todo: {allDay.map((b) => b.text).join('; ')}</span>
          )}
          <div className="slot-grid">
            {slots.map((s) => {
              const hhmm = toHHMM(s.from);
              const on = time === hhmm;
              return (
                <button
                  key={s.from}
                  type="button"
                  className={`slot${s.clash.length ? ' is-busy' : ''}${on ? ' is-on' : ''}`}
                  aria-pressed={on}
                  title={s.clash.length ? `Ocupado: ${s.clash.map(busyLabel).join('; ')}` : 'Livre'}
                  onClick={() => {
                    setLength(length_);
                    put(date, hhmm, length_);
                  }}
                >
                  {hhmm}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </fieldset>
  );
}
