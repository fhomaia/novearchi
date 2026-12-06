import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';

// Cloudflare Turnstile: proves the sender is a person without a puzzle in almost every case.
// Production sets VITE_TURNSTILE_SITE_KEY; local development falls back to Cloudflare's public
// test key, which always passes.
const SITE_KEY = (import.meta.env.VITE_TURNSTILE_SITE_KEY as string | undefined)
  ?? (import.meta.env.DEV ? '1x00000000000000000000AA' : undefined);

const SCRIPT_URL = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';

interface TurnstileApi {
  render: (container: HTMLElement, options: Record<string, unknown>) => string;
  reset: (widgetId: string) => void;
  remove: (widgetId: string) => void;
}

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

let scriptPromise: Promise<TurnstileApi> | null = null;

const loadTurnstile = (): Promise<TurnstileApi> => {
  scriptPromise ??= new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = SCRIPT_URL;
    script.async = true;
    script.onload = () => (window.turnstile ? resolve(window.turnstile) : reject(new Error('Turnstile missing')));
    script.onerror = () => {
      scriptPromise = null;
      reject(new Error('Turnstile script failed to load'));
    };
    document.head.appendChild(script);
  });
  return scriptPromise;
};

/**
 * Renders the Turnstile widget into `container` (invisible unless Cloudflare needs the person to
 * tick a box) and keeps a fresh token. Tokens work once, so call `reset` after each send.
 */
export function useTurnstile(container: RefObject<HTMLElement>) {
  const [token, setToken] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const widget = useRef<string>();

  useEffect(() => {
    if (!SITE_KEY) return;
    let cancelled = false;
    loadTurnstile()
      .then((turnstile) => {
        if (cancelled || !container.current) return;
        widget.current = turnstile.render(container.current, {
          sitekey: SITE_KEY,
          appearance: 'interaction-only',
          language: 'pt-br',
          callback: (t: string) => {
            setToken(t);
            setFailed(false);
          },
          'expired-callback': () => setToken(null),
          'error-callback': () => {
            setToken(null);
            setFailed(true);
          },
        });
      })
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
      if (widget.current) window.turnstile?.remove(widget.current);
      widget.current = undefined;
    };
  }, [container]);

  const reset = useCallback(() => {
    setToken(null);
    if (widget.current) window.turnstile?.reset(widget.current);
  }, []);

  return { token, failed, required: !!SITE_KEY, reset };
}
