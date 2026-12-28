/**
 * True PR OAuth backend: stateless handlers, run by server/worker.ts and by the Vite dev server.
 *
 *   GET  /api/auth/start     -> redirect to Hevy's consent screen (sets a state cookie)
 *   GET  /api/auth/callback  -> verify state, exchange the code, set HttpOnly cookies, redirect to the app
 *   POST /api/auth/session   -> return a fresh access token to the browser (from the callback, or by refreshing)
 *   POST /api/auth/logout    -> clear cookies
 *
 * The client secret and the refresh token never reach browser JavaScript.
 * The server stores nothing: the refresh token lives in an HttpOnly cookie on the user's browser.
 * Nothing here logs tokens or token responses.
 *
 * Docs: https://developers.hevy.com/authentication (fetched 2026-12-19)
 */

export const AUTHORIZE_URL = 'https://hevy.com/oauth/authorize';
export const TOKEN_URL = 'https://hevy.com/api/token';

const STATE_COOKIE = 'tp_state';
const ACCESS_COOKIE = 'tp_at';
const REFRESH_COOKIE = 'tp_rt';
const COOKIE_PATH = '/api/auth';
const REFRESH_MAX_AGE = 60 * 60 * 24 * 90; // 90 days; Hevy does not document refresh-token lifetime.

export interface AuthEnv {
  HEVY_CLIENT_ID?: string;
  HEVY_CLIENT_SECRET?: string;
  HEVY_REDIRECT_URI?: string;
}

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

interface TokenResponse {
  access_token: string;
  token_type?: string;
  expires_in?: number;
  refresh_token?: string;
  user_id?: string;
  username?: string;
  profile_pic?: string | null;
}

function isSecure(req: Request): boolean {
  const url = new URL(req.url);
  if (url.protocol === 'https:') return true;
  return req.headers.get('x-forwarded-proto') === 'https';
}

function cookie(name: string, value: string, maxAge: number, secure: boolean): string {
  const parts = [`${name}=${value}`, `Path=${COOKIE_PATH}`, 'HttpOnly', 'SameSite=Lax', `Max-Age=${maxAge}`];
  if (secure) parts.push('Secure');
  return parts.join('; ');
}

function clearCookie(name: string, secure: boolean): string {
  return cookie(name, '', 0, secure);
}

export function parseCookies(header: string | null): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    out[part.slice(0, i).trim()] = part.slice(i + 1).trim();
  }
  return out;
}

function randomState(): string {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function b64urlEncode(s: string): string {
  return btoa(unescape(encodeURIComponent(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function b64urlDecode(s: string): string {
  const pad = s.replace(/-/g, '+').replace(/_/g, '/');
  return decodeURIComponent(escape(atob(pad + '='.repeat((4 - (pad.length % 4)) % 4))));
}

function redirect(location: string, cookies: string[] = []): Response {
  const headers = new Headers({ Location: location, 'Cache-Control': 'no-store' });
  for (const c of cookies) headers.append('Set-Cookie', c);
  return new Response(null, { status: 302, headers });
}

function json(status: number, body: unknown, cookies: string[] = []): Response {
  const headers = new Headers({ 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  for (const c of cookies) headers.append('Set-Cookie', c);
  return new Response(JSON.stringify(body), { status, headers });
}

function redirectUri(req: Request, env: AuthEnv): string {
  if (env.HEVY_REDIRECT_URI) return env.HEVY_REDIRECT_URI;
  const url = new URL(req.url);
  return `${url.origin}${COOKIE_PATH}/callback`;
}

function configured(env: AuthEnv): boolean {
  return Boolean(env.HEVY_CLIENT_ID && env.HEVY_CLIENT_SECRET);
}

async function tokenRequest(env: AuthEnv, params: Record<string, string>, fetchImpl: FetchLike): Promise<TokenResponse | { error: number; reason?: string }> {
  const body = new URLSearchParams({
    ...params,
    client_id: env.HEVY_CLIENT_ID ?? '',
    client_secret: env.HEVY_CLIENT_SECRET ?? '',
  });
  let res: Response;
  try {
    res = await fetchImpl(TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
      body: body.toString(),
    });
  } catch {
    return { error: 502 };
  }
  const data = (await res.json().catch(() => null)) as (Partial<TokenResponse> & { error?: unknown }) | null;
  // Hevy answers { error: 'invalid_grant' | 'invalid_client', error_description } (checked 2026-12-28).
  if (!res.ok) return { error: res.status, reason: typeof data?.error === 'string' ? data.error : undefined };
  if (typeof data?.access_token !== 'string') return { error: 502 };
  return data as TokenResponse;
}

function accessCookieValue(t: TokenResponse): string {
  const expiresAt = Date.now() + (t.expires_in ?? 3600) * 1000;
  return b64urlEncode(JSON.stringify({ t: t.access_token, e: expiresAt, u: t.username ?? null, i: t.user_id ?? null }));
}

/** Reject cross-site POSTs (belt and braces on top of SameSite=Lax). */
function sameOrigin(req: Request): boolean {
  const origin = req.headers.get('origin');
  if (!origin) return true;
  const host = req.headers.get('x-forwarded-host') ?? req.headers.get('host') ?? new URL(req.url).host;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

export async function handleAuth(req: Request, env: AuthEnv, fetchImpl: FetchLike = fetch): Promise<Response> {
  const url = new URL(req.url);
  const action = url.pathname.replace(/\/+$/, '').split('/').pop();
  const secure = isSecure(req);

  if (action === 'start' && req.method === 'GET') {
    if (!configured(env)) return redirect('/#/?auth_error=not_configured');
    const state = randomState();
    const target = new URL(AUTHORIZE_URL);
    target.searchParams.set('client_id', env.HEVY_CLIENT_ID!);
    target.searchParams.set('redirect_uri', redirectUri(req, env));
    target.searchParams.set('state', state);
    return redirect(target.toString(), [cookie(STATE_COOKIE, state, 600, secure)]);
  }

  if (action === 'callback' && req.method === 'GET') {
    const cookies = parseCookies(req.headers.get('cookie'));
    const clearState = clearCookie(STATE_COOKIE, secure);
    const err = url.searchParams.get('error');
    if (err) return redirect(`/#/?auth_error=${encodeURIComponent(err === 'access_denied' ? 'access_denied' : 'oauth_error')}`, [clearState]);
    const code = url.searchParams.get('code');
    const state = url.searchParams.get('state');
    const expected = cookies[STATE_COOKIE];
    if (!code || !state || !expected || !safeEqual(state, expected)) {
      return redirect('/#/?auth_error=state_mismatch', [clearState]);
    }
    if (!configured(env)) return redirect('/#/?auth_error=not_configured', [clearState]);
    const tok = await tokenRequest(env, { grant_type: 'authorization_code', code }, fetchImpl);
    if ('error' in tok) {
      console.warn(`[auth] code exchange failed with HTTP ${tok.error} ${tok.reason ?? ''}`);
      return redirect('/#/?auth_error=exchange_failed', [clearState]);
    }
    const set = [clearState, cookie(ACCESS_COOKIE, accessCookieValue(tok), 300, secure)];
    if (tok.refresh_token) set.push(cookie(REFRESH_COOKIE, tok.refresh_token, REFRESH_MAX_AGE, secure));
    return redirect('/#/sync', set);
  }

  if (action === 'session' && req.method === 'POST') {
    if (!sameOrigin(req)) return json(403, { error: 'forbidden' });
    const cookies = parseCookies(req.headers.get('cookie'));
    // 1) Fresh access token handed over from the callback (one-time).
    if (cookies[ACCESS_COOKIE]) {
      try {
        const v = JSON.parse(b64urlDecode(cookies[ACCESS_COOKIE])) as { t: string; e: number; u: string | null; i?: string | null };
        if (v.t && v.e > Date.now() + 30_000) {
          return json(200, { access_token: v.t, expires_at: v.e, username: v.u, user_id: v.i ?? null }, [clearCookie(ACCESS_COOKIE, secure)]);
        }
      } catch {
        /* fall through to refresh */
      }
    }
    // 2) Refresh. Each refresh token works once: rotate the cookie.
    const rt = cookies[REFRESH_COOKIE];
    if (!rt) return json(401, { error: 'not_connected' }, [clearCookie(ACCESS_COOKIE, secure)]);
    if (!configured(env)) return json(500, { error: 'not_configured' });
    const tok = await tokenRequest(env, { grant_type: 'refresh_token', refresh_token: rt }, fetchImpl);
    if ('error' in tok) {
      console.warn(`[auth] refresh failed with HTTP ${tok.error} ${tok.reason ?? ''}`);
      // invalid_client means this server's own credentials are wrong. The browser deletes imported data
      // when access is gone, so that must never look like the user leaving.
      const gone = tok.reason !== 'invalid_client' && (tok.error === 400 || tok.error === 401 || tok.error === 403);
      return json(gone ? 401 : 502, { error: gone ? 'not_connected' : 'refresh_failed' }, gone ? [clearCookie(REFRESH_COOKIE, secure), clearCookie(ACCESS_COOKIE, secure)] : []);
    }
    const set = [clearCookie(ACCESS_COOKIE, secure)];
    if (tok.refresh_token) set.push(cookie(REFRESH_COOKIE, tok.refresh_token, REFRESH_MAX_AGE, secure));
    const expiresAt = Date.now() + (tok.expires_in ?? 3600) * 1000;
    return json(200, { access_token: tok.access_token, expires_at: expiresAt, username: null, user_id: tok.user_id ?? null }, set);
  }

  if (action === 'logout' && req.method === 'POST') {
    if (!sameOrigin(req)) return json(403, { error: 'forbidden' });
    return json(200, { ok: true }, [clearCookie(REFRESH_COOKIE, secure), clearCookie(ACCESS_COOKIE, secure), clearCookie(STATE_COOKIE, secure)]);
  }

  return json(404, { error: 'not_found' });
}
