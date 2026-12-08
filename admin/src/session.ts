import { createContext, useContext } from 'react';
import type { BriefingItem, Project } from './api';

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
}

export const SessionContext = createContext<Session | null>(null);

export function useSession(): Session {
  const session = useContext(SessionContext);
  if (!session) throw new Error('useSession outside Layout');
  return session;
}
