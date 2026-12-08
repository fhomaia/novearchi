// Who is calling the admin API. Cloudflare Access sits in front of admin.9arquitetura.com.br,
// signs every request it lets through with a JWT, and we check that token again here so the
// API stays closed even when reached some other way (workers.dev, a missing Access rule).

interface Jwk {
  kid: string;
  kty: string;
  n: string;
  e: string;
  alg?: string;
}

interface AccessClaims {
  aud: string | string[];
  email?: string;
  exp: number;
  iss: string;
}

// Access rotates its keys rarely; keep them for the life of the isolate, refetch on an unknown kid
let keys: Map<string, CryptoKey> | null = null;

async function loadKeys(teamDomain: string): Promise<Map<string, CryptoKey>> {
  const response = await fetch(`https://${teamDomain}/cdn-cgi/access/certs`);
  if (!response.ok) throw new Error(`Access certs ${response.status}`);
  const { keys: jwks } = (await response.json()) as { keys: Jwk[] };
  const map = new Map<string, CryptoKey>();
  for (const jwk of jwks) {
    if (jwk.kty !== 'RSA') continue;
    map.set(
      jwk.kid,
      await crypto.subtle.importKey(
        'jwk',
        { kty: jwk.kty, n: jwk.n, e: jwk.e, alg: 'RS256', ext: true },
        { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
        false,
        ['verify'],
      ),
    );
  }
  return map;
}

const base64url = (text: string): Uint8Array =>
  Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

const decodeJson = <T>(part: string): T => JSON.parse(new TextDecoder().decode(base64url(part)));

/** Email inside a valid Access token for our application, or null */
async function verifiedEmail(token: string, env: Env): Promise<string | null> {
  const [head, body, signature] = token.split('.');
  if (!head || !body || !signature) return null;
  const header = decodeJson<{ alg: string; kid: string }>(head);
  if (header.alg !== 'RS256') return null;

  if (!keys?.has(header.kid)) keys = await loadKeys(env.ACCESS_TEAM_DOMAIN);
  const key = keys.get(header.kid);
  if (!key) return null;
  const valid = await crypto.subtle.verify(
    'RSASSA-PKCS1-v1_5',
    key,
    base64url(signature),
    new TextEncoder().encode(`${head}.${body}`),
  );
  if (!valid) return null;

  const claims = decodeJson<AccessClaims>(body);
  const audiences = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  if (!audiences.includes(env.ACCESS_AUD)) return null;
  if (claims.iss !== `https://${env.ACCESS_TEAM_DOMAIN}`) return null;
  if (claims.exp * 1000 < Date.now()) return null;
  return claims.email?.toLowerCase() ?? null;
}

export const allowedEmails = (env: Env) =>
  (env.ADMIN_EMAILS ?? '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);

/** The signed-in team member's email, or null when the request must be refused */
export async function adminEmail(request: Request, env: Env): Promise<string | null> {
  // `wrangler dev` only: there is no Access in front of the local server. The variable lives in
  // .dev.vars, which is never deployed; it must never be set as a secret in production.
  // (The host can't tell them apart: `wrangler dev` rewrites the URL to the route's domain.)
  if (env.DEV_ADMIN_EMAIL) return env.DEV_ADMIN_EMAIL.toLowerCase();
  const token = request.headers.get('Cf-Access-Jwt-Assertion');
  if (!token || !env.ACCESS_AUD || !env.ACCESS_TEAM_DOMAIN) return null;
  let email: string | null;
  try {
    email = await verifiedEmail(token, env);
  } catch (e) {
    console.error('access token check failed', e);
    return null;
  }
  return email && allowedEmails(env).includes(email) ? email : null;
}
