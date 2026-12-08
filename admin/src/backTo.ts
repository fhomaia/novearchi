import { useLocation } from 'react-router-dom';

/** Where a page's "voltar" leads: passed by the link that opened it, as router state */
export interface Back {
  to: string;
  label: string;
  /** That page's own router state, so its "voltar" still works when returned to */
  state?: unknown;
}

export const backState = (to: string, label: string, state?: unknown) => ({
  back: { to, label, state } satisfies Back,
});

/** The page that opened this one, or `fallback` (opened directly, or from the menu) */
export function useBack(fallback: Back): Back {
  const state = useLocation().state as { back?: Back } | null;
  return state?.back ?? fallback;
}
