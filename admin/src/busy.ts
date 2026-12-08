// What already takes up the days: the projects' appointments, the events made in the calendar and
// the shown Google calendars. Used to pick free times, and to warn about crowded deadlines.
import { useEffect, useMemo, useState } from 'react';
import { google, type GoogleStatus, type OuterEvent } from './api';
import { useSession } from './session';
import { appointmentsOf, splitDateTime, type AgendaKind } from '../../src/projects/stages';

export const toMinutes = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
};
export const toHHMM = (minutes: number) =>
  `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
export const addDays = (date: string, days: number) => {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

/** Something taking up time on a day: a project's appointment or an event of a shown Google calendar */
export interface Busy {
  date: string;
  /** Minutes from midnight; absent for all-day ones */
  from?: number;
  to?: number;
  text: string;
  /** For the projects' appointments: which, and of what kind */
  key?: string;
  kind?: AgendaKind;
}

// The Google side, asked once per stretch of days and kept for a minute
let statusOnce: Promise<GoogleStatus | null> | null = null;
/** Google's status, asked once for the whole page */
export const googleStatus = () => (statusOnce ??= google.status().catch(() => null));
const eventsCache = new Map<string, { at: number; events: Promise<OuterEvent[]> }>();
function googleEvents(from: string, to: string): Promise<OuterEvent[]> {
  const key = `${from}/${to}`;
  const hit = eventsCache.get(key);
  if (hit && Date.now() - hit.at < 60_000) return hit.events;
  const events = googleStatus().then((s) => (s?.connected?.can_read ? google.events(from, to).catch(() => []) : []));
  eventsCache.set(key, { at: Date.now(), events });
  return events;
}

/**
 * Busy times between two days: the projects' appointments, the events made in the calendar and the
 * shown Google calendars, but the one being edited (`skip`: "project.stage.field" or "evento:<id>")
 */
export function useBusy(from: string, to: string, skip: string) {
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
        key: `${a.projectId}.${a.stage}.${a.field}`,
        kind: a.kind,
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

