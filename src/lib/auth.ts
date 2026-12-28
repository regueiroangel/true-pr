/**
 * Browser side of OAuth. The access token lives only in memory; the refresh token is an HttpOnly
 * cookie the serverless function rotates. Concurrent refreshes are collapsed into one request,
 * because each Hevy refresh token works once.
 */
let accessToken: string | null = null;
let expiresAt = 0;
let inflight: Promise<string | null> | null = null;
let lastUsername: string | null = null;
let lastUserId: string | null = null;

export function connectUrl(): string {
  return '/api/auth/start';
}

/** Each refresh token works once, so only one tab at a time may ask for a session. */
function withTabLock<T>(fn: () => Promise<T>): Promise<T> {
  const locks = typeof navigator === 'undefined' ? undefined : navigator.locks;
  return locks ? (locks.request('truepr-auth', fn) as Promise<T>) : fn();
}

async function requestSession(): Promise<string | null> {
  const res = await fetch('/api/auth/session', { method: 'POST', credentials: 'same-origin', headers: { 'X-True-PR': '1' } });
  if (res.status === 401) {
    accessToken = null;
    return null;
  }
  if (!res.ok) throw new Error(`Could not reach the sign-in service (HTTP ${res.status}).`);
  const body = (await res.json()) as { access_token: string; expires_at: number; username: string | null; user_id?: string | null };
  accessToken = body.access_token;
  expiresAt = body.expires_at;
  if (body.username) lastUsername = body.username;
  if (body.user_id) lastUserId = body.user_id;
  return accessToken;
}

/** Returns a valid access token, refreshing if needed; null if not connected. */
export async function getAccessToken(force = false): Promise<string | null> {
  if (!force && accessToken && Date.now() < expiresAt - 60_000) return accessToken;
  if (!inflight) inflight = withTabLock(requestSession).finally(() => (inflight = null));
  return inflight;
}

export function sessionUsername(): string | null {
  return lastUsername;
}

/** Hevy account of the current session, when Hevy says it. */
export function sessionUserId(): string | null {
  return lastUserId;
}

export async function logout(): Promise<void> {
  accessToken = null;
  expiresAt = 0;
  await fetch('/api/auth/logout', { method: 'POST', credentials: 'same-origin' }).catch(() => undefined);
}
