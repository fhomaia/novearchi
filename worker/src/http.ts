// Small helpers shared by the admin API handlers

export const MAX_NOTES = 20_000;
export const MAX_FIELD = 200;
export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });

/** The request body when it is a JSON object, else null */
export const readJson = async (request: Request): Promise<Record<string, unknown> | null> => {
  try {
    const body = await request.json();
    return body && typeof body === 'object' && !Array.isArray(body) ? (body as Record<string, unknown>) : null;
  } catch {
    return null;
  }
};

/** A short text field from a request body: trimmed and capped, '' when missing */
export const field = (value: unknown) => (typeof value === 'string' ? value.trim().slice(0, MAX_FIELD) : '');
