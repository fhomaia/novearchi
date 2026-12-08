import React, { Fragment, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useSession } from '../session';
import { Icon } from '../icons';
import GoogleCalendar from '../GoogleCalendar';
import EventPanel from '../EventPanel';
import { google, type GoogleStatus, type OuterEvent } from '../api';
import { appointmentsOf, splitDateTime, type AgendaKind, type Appointment } from '../../../src/projects/stages';

type Kind = AgendaKind | 'google';
const KINDS: { id: Kind; label: string }[] = [
  { id: 'reuniao', label: 'Reuniões' },
  { id: 'visita', label: 'Visitas' },
  { id: 'entrega', label: 'Entregas' },
  { id: 'evento', label: 'Eventos' },
];
const WEEKDAYS = ['seg', 'ter', 'qua', 'qui', 'sex', 'sáb', 'dom'];
const MAX_PER_DAY = 4;
/**
 * Events made in the calendar take the colour of who made them: one per team member, in the team's
 * order, apart from the kinds' colours (orange, blue, green)
 */
const PERSON_COLORS = ['#8a4fc2', '#c2185b', '#00838f', '#8d6e63', '#5c6bc0', '#b8860b'];
const UNKNOWN_COLOR = '#9a9597';

/** The member's name; before they ever open the admin, the part of the email before @ */
const personName = (member: { email: string; name: string | null }) => member.name ?? member.email.split('@')[0];

/** Today in Brasília, YYYY-MM-DD */
const todayIso = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());

const iso = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

const monthTitle = (year: number, month: number) => {
  const text = new Date(year, month, 1).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
  return text.charAt(0).toUpperCase() + text.slice(1);
};

/** Earliest first; all-day ones before timed ones on the same day */
const byWhen = (a: Appointment, b: Appointment) =>
  a.date.localeCompare(b.date) || (a.time ?? '').localeCompare(b.time ?? '');

const projectLink = (a: Appointment) => `/projetos?projeto=${a.projectId}`;

/** Month view of the appointments in the projects' fields (meetings, visits, deliveries) and a list of the next ones */
export default function Calendar() {
  const { projects, events, team, email: me } = useSession();
  const colorOf = (by?: string) => {
    const i = by ? team.findIndex((t) => t.email === by) : -1;
    return i >= 0 ? PERSON_COLORS[i % PERSON_COLORS.length] : UNKNOWN_COLOR;
  };
  /** An event made in the calendar in its maker's colour; the projects' appointments keep their kind's */
  const paint = (a: Appointment) =>
    a.kind === 'evento'
      ? ({ ['--kind' as string]: colorOf(a.by), ['--kind-soft' as string]: `${colorOf(a.by)}1f` } as React.CSSProperties)
      : undefined;
  const makers = team.filter((t) => events.some((e) => e.created_by === t.email));
  const today = todayIso();
  // The month shown lives in the URL (?mes=2026-12), so going back to it keeps the place
  const [params, setParams] = useSearchParams();
  const [y, m] = (params.get('mes') ?? today.slice(0, 7)).split('-').map(Number);
  const year = Number.isFinite(y) ? y : Number(today.slice(0, 4));
  const month = Number.isFinite(m) ? m - 1 : Number(today.slice(5, 7)) - 1;
  const [hidden, setHidden] = useState<Kind[]>([]);
  const [status, setStatus] = useState<GoogleStatus | null>(null);
  const [outer, setOuter] = useState<OuterEvent[]>([]);
  const [outerFailed, setOuterFailed] = useState(false);
  // Bumped when the calendars shown change, to ask for their events again
  const [shownVersion, setShownVersion] = useState(0);

  useEffect(() => {
    google.status().then(setStatus, () => setStatus(null));
  }, []);

  // The projects' appointments and the events made here, in one list (an event's id goes in `field`)
  const all = useMemo(
    () =>
      [
        ...projects.flatMap(appointmentsOf),
        ...events.map((e): Appointment => {
          const { date, time, end } = splitDateTime(e.quando);
          const project = projects.find((p) => p.id === e.project_id);
          return {
            projectId: e.project_id ?? '', project: e.titulo, stage: 'evento', field: e.id, by: e.created_by,
            title: project ? project.nome : 'Evento', kind: 'evento', date, ...(time ? { time } : {}), ...(end ? { end } : {}),
          };
        }),
      ].sort(byWhen),
    [projects, events],
  );
  const shown = all.filter((a) => !hidden.includes(a.kind));

  // Changes one thing in the address, keeping the rest (month, open event)
  const setParam = (changes: Record<string, string | null>) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        for (const [k, v] of Object.entries(changes)) {
          if (v === null) next.delete(k);
          else next.set(k, v);
        }
        return next;
      },
      { replace: true },
    );
  const goTo = (offset: number) => {
    const d = new Date(year, month + offset, 1);
    setParam({ mes: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}` });
  };

  // The event panel: ?evento=<id> to change one, ?evento=novo&dia=<day> to make one
  const openId = params.get('evento');
  const openEvent = openId && openId !== 'novo' ? events.find((e) => e.id === openId) ?? null : null;
  const panelOpen = openId === 'novo' || !!openEvent;
  const newOn = (day: string | null) => setParam({ evento: 'novo', dia: day });
  const closePanel = () => setParam({ evento: null, dia: null });

  // Whole weeks, Monday first, covering the month
  const days = useMemo(() => {
    const first = new Date(year, month, 1);
    const start = new Date(year, month, 1 - ((first.getDay() + 6) % 7));
    const last = new Date(year, month + 1, 0);
    const end = new Date(year, month, last.getDate() + 6 - ((last.getDay() + 6) % 7));
    const list: Date[] = [];
    for (let d = start; d <= end; d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1)) list.push(d);
    return list;
  }, [year, month]);

  // Events of the account's other Google calendars in the days on screen
  const from = iso(days[0]);
  const to = iso(days[days.length - 1]);
  const canRead = !!status?.connected?.can_read;
  useEffect(() => {
    if (!canRead) {
      setOuter([]);
      return;
    }
    let stale = false;
    setOuterFailed(false);
    google.events(from, to).then(
      (events) => !stale && setOuter(events),
      () => !stale && (setOuter([]), setOuterFailed(true)),
    );
    return () => {
      stale = true;
    };
  }, [canRead, from, to, shownVersion]);

  // Each day's entries, the project ones and the Google ones, all-day first and then by time
  const byDay = new Map<string, { key: string; time: string; node: ReactNode }[]>();
  const add = (date: string, entry: { key: string; time: string; node: ReactNode }) =>
    byDay.set(date, [...(byDay.get(date) ?? []), entry]);
  for (const a of shown) {
    add(a.date, {
      key: `${a.projectId}-${a.stage}-${a.field}`,
      time: a.time ?? '',
      node: a.kind === 'evento' ? (
        <button
          type="button"
          className={`event kind-evento${openId === a.field ? ' is-open' : ''}`}
          style={paint(a)}
          title={`${a.time ? `${a.time}${a.end ? `–${a.end}` : ''} · ` : ''}${a.project}`}
          onClick={() => setParam({ evento: a.field, dia: null })}
        >
          {a.time && <span className="event-time">{a.time}</span>}
          <span className="event-text">{a.project}</span>
        </button>
      ) : (
        <Link to={projectLink(a)} className={`event kind-${a.kind}`} style={paint(a)} title={`${a.time ? `${a.time}${a.end ? `–${a.end}` : ''} · ` : ''}${a.title} · ${a.project}`}>
          {a.time && <span className="event-time">{a.time}</span>}
          <span className="event-text">{a.project}</span>
        </Link>
      ),
    });
  }
  if (!hidden.includes('google')) {
    for (const e of outer) {
      // An all-day event spanning days shows on each of them
      for (let d = e.date; d <= (e.last ?? e.date); d = iso(new Date(Number(d.slice(0, 4)), Number(d.slice(5, 7)) - 1, Number(d.slice(8, 10)) + 1))) {
        add(d, {
          key: `${e.id}-${d}`,
          time: e.time ?? '',
          node: (
            <a
              href={e.link}
              target="_blank"
              rel="noopener noreferrer"
              className="event event-outer"
              style={{ ['--kind' as string]: e.color }}
              title={`${e.time ? `${e.time}${e.end ? `–${e.end}` : ''} · ` : ''}${e.title} · ${e.calendar} (Google)`}
            >
              {e.time && <span className="event-time">{e.time}</span>}
              <span className="event-text">{e.title}</span>
            </a>
          ),
        });
      }
    }
  }
  for (const list of byDay.values()) list.sort((a, b) => a.time.localeCompare(b.time));
  const upcoming = shown.filter((a) => a.date >= today).slice(0, 12);

  return (
    <div className="page calendar-page">
      <div className="projects-bar">
        <h1 className="display">Calendário</h1>
        <button type="button" className="btn btn-orange btn-compact" onClick={() => newOn(null)}>
          <Icon name="plus" size={16} />
          Novo evento
        </button>
        <div className="kind-filter" role="group" aria-label="Mostrar">
          {[...KINDS, ...(canRead ? [{ id: 'google' as const, label: 'Google' }] : [])].map((k) => {
            const on = !hidden.includes(k.id);
            return (
              <button
                key={k.id}
                type="button"
                className={`chip kind-chip kind-${k.id}${on ? ' is-on' : ''}`}
                aria-pressed={on}
                onClick={() => setHidden((h) => (on ? [...h, k.id] : h.filter((x) => x !== k.id)))}
              >
                <span className="kind-dot" aria-hidden="true" />
                {k.label}
              </button>
            );
          })}
        </div>
      </div>

      {makers.length > 0 && !hidden.includes('evento') && (
        <div className="person-legend" aria-label="Eventos por quem criou">
          <span className="muted">Eventos criados por:</span>
          {makers.map((member) => (
            <span key={member.email} className="person-chip">
              <span className="kind-dot" style={{ background: colorOf(member.email) }} aria-hidden="true" />
              {personName(member)}
              {member.email === me ? ' (você)' : ''}
            </span>
          ))}
        </div>
      )}

      <div className="calendar-body">
        <section className="panel month" aria-label={monthTitle(year, month)}>
          <header className="month-head">
            <h2>{monthTitle(year, month)}</h2>
            <div className="month-nav">
              <button type="button" className="icon-btn" aria-label="Mês anterior" onClick={() => goTo(-1)}>
                <Icon name="back" size={16} />
              </button>
              <button type="button" className="btn btn-outline btn-compact" onClick={() => setParams({}, { replace: true })}>
                Hoje
              </button>
              <button type="button" className="icon-btn" aria-label="Próximo mês" onClick={() => goTo(1)}>
                <Icon name="arrow" size={16} />
              </button>
            </div>
          </header>
          {outerFailed && <p className="error small">Não foi possível trazer os eventos das suas agendas do Google.</p>}
          <div className="month-grid">
            {WEEKDAYS.map((w) => (
              <div key={w} className="month-weekday">
                {w}
              </div>
            ))}
            {days.map((d) => {
              const key = iso(d);
              const items = byDay.get(key) ?? [];
              const outside = d.getMonth() !== month;
              return (
                <div
                  key={key}
                  className={`month-day${outside ? ' is-outside' : ''}${key === today ? ' is-today' : ''}${openId === 'novo' && params.get('dia') === key ? ' is-picked' : ''}`}
                  // A click on the day (not on an event) makes an event there
                  onClick={(e) => {
                    if (!(e.target as HTMLElement).closest('.event, .event-more')) newOn(key);
                  }}
                  title="Clique para criar um evento neste dia"
                >
                  <span className="month-day-number">{d.getDate()}</span>
                  {items.slice(0, MAX_PER_DAY).map((item) => (
                    <Fragment key={item.key}>{item.node}</Fragment>
                  ))}
                  {items.length > MAX_PER_DAY && <span className="event-more">+{items.length - MAX_PER_DAY}</span>}
                </div>
              );
            })}
          </div>
        </section>

        <aside className="panel upcoming">
          {panelOpen ? (
            <EventPanel key={openEvent?.id ?? 'novo'} event={openEvent} day={params.get('dia')} onClose={closePanel} />
          ) : (
          <>
          {status && (
            <GoogleCalendar status={status} onStatus={setStatus} onShown={() => setShownVersion((v) => v + 1)} />
          )}
          <h2 className="side-title">Próximos</h2>
          {upcoming.length === 0 ? (
            <p className="empty">
              Nenhum agendamento pela frente. As datas de reunião, visitas e entregas preenchidas nos projetos aparecem
              aqui.
            </p>
          ) : (
            <ul className="upcoming-list">
              {upcoming.map((a) => (
                <li key={`${a.projectId}-${a.stage}-${a.field}`}>
                  <Link
                    to={a.kind === 'evento' ? `/calendario?evento=${a.field}` : projectLink(a)}
                    className={`upcoming-item kind-${a.kind}`}
                    style={paint(a)}
                  >
                    <span className="upcoming-date">
                      <strong>{a.date.slice(8, 10)}</strong>
                      {new Date(`${a.date}T12:00`).toLocaleDateString('pt-BR', { month: 'short' }).replace('.', '')}
                    </span>
                    <span className="upcoming-text">
                      <strong>{a.project}</strong>
                      <span className="muted small">
                        {a.title}
                        {a.date === today ? ' · hoje' : ''}
                        {a.time ? ` · ${a.time}${a.end ? `–${a.end}` : ''}` : ' · dia inteiro'}
                      </span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          </>
          )}
        </aside>
      </div>
    </div>
  );
}
