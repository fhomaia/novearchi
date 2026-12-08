import { useEffect, useRef } from 'react';

/** How long after the last change it saves */
export const AUTOSAVE_MS = 900;

/**
 * Saves a form by itself: `save` runs a moment after the last change (`snapshot`, anything that
 * changes with the form), one save at a time, and once more on the way out if something is pending.
 * `dirty` says whether there is anything to save.
 */
export function useAutosave(snapshot: string, dirty: boolean, save: () => Promise<unknown>, delay = AUTOSAVE_MS) {
  const latest = useRef({ save, dirty });
  latest.current = { save, dirty };
  const queue = useRef<Promise<unknown>>(Promise.resolve());

  const run = () => {
    queue.current = queue.current
      .then(() => (latest.current.dirty ? latest.current.save() : undefined))
      .catch(() => {});
    return queue.current;
  };

  useEffect(() => {
    if (!dirty) return;
    const timer = setTimeout(run, delay);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- a change of the form restarts the wait
  }, [snapshot, dirty]);

  // Leaving (another project, another stage, the panel closed) saves what is pending
  useEffect(
    () => () => {
      if (latest.current.dirty) void run();
    },
    [],
  );

  /** Saves now what is pending (before sending an invitation, moving the project…) */
  return run;
}
