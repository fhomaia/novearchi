import { useEffect, useState } from 'react';
import { google, type InviteView } from './api';

// The invitations sent, shared by every appointment shown: loaded once, and again after each save
let invites: InviteView[] = [];
let loading: Promise<void> | null = null;
const listeners = new Set<(list: InviteView[]) => void>();

export const publishInvites = (list: InviteView[]) => {
  invites = list;
  listeners.forEach((l) => l(list));
};

/** Asks the server again (after a save: the time or the guests may no longer match the invitation) */
export function refreshInvites(): Promise<void> {
  loading = google.invites().then(publishInvites, () => {});
  return loading;
}

export function useInvites(): InviteView[] {
  const [list, setList] = useState(invites);
  useEffect(() => {
    listeners.add(setList);
    if (!loading) void refreshInvites();
    return () => {
      listeners.delete(setList);
    };
  }, []);
  return list;
}
