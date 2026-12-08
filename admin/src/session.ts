import { createContext, useContext } from 'react';
import type { BriefingItem, CalendarEvent, Project, TeamMember } from './api';

export interface Session {
  email: string;
  /** Google account name, or the part of the email before @ */
  name: string;
  briefings: BriefingItem[];
  /** Replaces one briefing in the shared list (after an edit) or drops it (null, after a delete) */
  patchBriefing: (id: string, item: Partial<BriefingItem> | null) => void;
  /** Loads the list again (after creating a briefing) */
  refresh: () => Promise<void>;
  projects: Project[];
  /** Puts a created or changed project in the shared list, or drops it (null, after a delete) */
  patchProject: (id: string, project: Project | null) => void;
  /** Opens the new-project form, from the menu or any page */
  newProject: () => void;
  /** The team, in a fixed order */
  team: TeamMember[];
  /** Events made in the calendar */
  events: CalendarEvent[];
  /** Puts a created or changed event in the shared list, or drops it (null) */
  patchEvent: (id: string, event: CalendarEvent | null) => void;
}

export const SessionContext = createContext<Session | null>(null);

export function useSession(): Session {
  const session = useContext(SessionContext);
  if (!session) throw new Error('useSession outside Layout');
  return session;
}
