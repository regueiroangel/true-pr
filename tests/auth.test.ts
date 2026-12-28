import { describe, expect, it, vi } from 'vitest';
import { handleAuth, parseCookies, TOKEN_URL } from '../server/auth';

const env = { HEVY_CLIENT_ID: 'cid', HEVY_CLIENT_SECRET: 'csecret', HEVY_REDIRECT_URI: 'https://truepr.example/api/auth/callback' };
const base = 'https://truepr.example/api/auth';
const setCookies = (r: Response) => r.headers.getSetCookie();
const cookieVal = (r: Response, name: string) => parseCookies(setCookies(r).find((c) => c.startsWith(`${name}=`))?.split(';')[0] ?? null)[name];

describe('OAuth function', () => {
  it('start: redirects to Hevy with client_id, redirect_uri and a state cookie', async () => {
    const r = await handleAuth(new Request(`${base}/start`), env);
    expect(r.status).toBe(302);
    const loc = new URL(r.headers.get('location')!);
    expect(loc.origin + loc.pathname).toBe('https://hevy.com/oauth/authorize');
    expect(loc.searchParams.get('client_id')).toBe('cid');
    expect(loc.searchParams.get('redirect_uri')).toBe(env.HEVY_REDIRECT_URI);
    const state = loc.searchParams.get('state')!;
    expect(state.length).toBeGreaterThan(20);
    expect(cookieVal(r, 'tp_state')).toBe(state);
    expect(setCookies(r)[0]).toMatch(/HttpOnly; SameSite=Lax; Max-Age=600; Secure/);
    expect(loc.toString()).not.toContain('csecret');
  });

  it('start without configuration explains instead of redirecting to Hevy', async () => {
    const r = await handleAuth(new Request(`${base}/start`), {});
    expect(r.headers.get('location')).toBe('/#/?auth_error=not_configured');
  });

  it('callback: rejects a state mismatch without calling Hevy', async () => {
    const f = vi.fn();
    const r = await handleAuth(new Request(`${base}/callback?code=c&state=evil`, { headers: { cookie: 'tp_state=good' } }), env, f);
    expect(r.headers.get('location')).toBe('/#/?auth_error=state_mismatch');
    expect(f).not.toHaveBeenCalled();
  });

  it('callback: passes access_denied through', async () => {
    const r = await handleAuth(new Request(`${base}/callback?error=access_denied&state=s`, { headers: { cookie: 'tp_state=s' } }), env);
    expect(r.headers.get('location')).toBe('/#/?auth_error=access_denied');
  });

  it('callback: exchanges the code server-side and sets HttpOnly cookies, never the URL', async () => {
    const f = vi.fn(async (url: string, init?: RequestInit) => {
      expect(url).toBe(TOKEN_URL);
      const body = new URLSearchParams(String(init!.body));
      expect(Object.fromEntries(body)).toEqual({ grant_type: 'authorization_code', code: 'c0de', client_id: 'cid', client_secret: 'csecret' });
      return new Response(JSON.stringify({ access_token: 'AT1', expires_in: 3600, refresh_token: 'RT1', user_id: 'u', username: 'lifter' }), { status: 200 });
    });
    const r = await handleAuth(new Request(`${base}/callback?code=c0de&state=s`, { headers: { cookie: 'tp_state=s' } }), env, f);
    expect(r.status).toBe(302);
    expect(r.headers.get('location')).toBe('/#/sync');
    expect(cookieVal(r, 'tp_rt')).toBe('RT1');
    expect(cookieVal(r, 'tp_at')).toBeTruthy();
    expect(r.headers.get('location')).not.toContain('AT1');
    for (const c of setCookies(r)) expect(c).toContain('HttpOnly');
  });

  it('session: hands over the callback access token once', async () => {
    const f = vi.fn(async () => new Response(JSON.stringify({ access_token: 'AT1', expires_in: 3600, refresh_token: 'RT1', username: 'lifter' })));
    const cb = await handleAuth(new Request(`${base}/callback?code=c&state=s`, { headers: { cookie: 'tp_state=s' } }), env, f);
    const at = cookieVal(cb, 'tp_at');
    const r = await handleAuth(new Request(`${base}/session`, { method: 'POST', headers: { cookie: `tp_at=${at}; tp_rt=RT1` } }), env, f);
    expect(await r.json()).toMatchObject({ access_token: 'AT1', username: 'lifter' });
    expect(cookieVal(r, 'tp_at')).toBe('');
    expect(f).toHaveBeenCalledTimes(1); // no refresh needed
  });

  it('session: refreshes with the cookie and rotates the refresh token', async () => {
    const f = vi.fn(async (_u: string, init?: RequestInit) => {
      const body = Object.fromEntries(new URLSearchParams(String(init!.body)));
      expect(body).toMatchObject({ grant_type: 'refresh_token', refresh_token: 'RT1' });
      return new Response(JSON.stringify({ access_token: 'AT2', expires_in: 3600, refresh_token: 'RT2' }));
    });
    const r = await handleAuth(new Request(`${base}/session`, { method: 'POST', headers: { cookie: 'tp_rt=RT1' } }), env, f);
    expect((await r.json()).access_token).toBe('AT2');
    expect(cookieVal(r, 'tp_rt')).toBe('RT2');
  });

  it('session: a rejected refresh token disconnects cleanly', async () => {
    const f = vi.fn(async () => new Response('{}', { status: 400 }));
    const r = await handleAuth(new Request(`${base}/session`, { method: 'POST', headers: { cookie: 'tp_rt=RT1' } }), env, f);
    expect(r.status).toBe(401);
    expect(cookieVal(r, 'tp_rt')).toBe('');
  });

  it('session: a wrong client secret is our fault, so the user stays connected', async () => {
    const f = vi.fn(async () => new Response('{"error":"invalid_client","error_description":"Invalid client credentials"}', { status: 401 }));
    const r = await handleAuth(new Request(`${base}/session`, { method: 'POST', headers: { cookie: 'tp_rt=RT1' } }), env, f);
    expect(r.status).toBe(502);
    expect(setCookies(r)).toEqual([]);
  });

  it('session: Hevy being unreachable or answering nonsense keeps the user connected', async () => {
    const down = vi.fn(async () => Promise.reject(new Error('network')));
    const html = vi.fn(async () => new Response('<html>', { status: 200 }));
    for (const f of [down, html]) {
      const r = await handleAuth(new Request(`${base}/session`, { method: 'POST', headers: { cookie: 'tp_rt=RT1' } }), env, f);
      expect(r.status).toBe(502);
      expect(setCookies(r)).toEqual([]);
    }
  });

  it('callback: goes back to the app when Hevy cannot be reached', async () => {
    const f = vi.fn(async () => Promise.reject(new Error('network')));
    const r = await handleAuth(new Request(`${base}/callback?code=c&state=s`, { headers: { cookie: 'tp_state=s' } }), env, f);
    expect(r.headers.get('location')).toBe('/#/?auth_error=exchange_failed');
  });

  it('session: 401 when not connected; 403 for a cross-site POST', async () => {
    expect((await handleAuth(new Request(`${base}/session`, { method: 'POST' }), env)).status).toBe(401);
    const cross = new Request(`${base}/session`, { method: 'POST', headers: { origin: 'https://evil.example', host: 'truepr.example', cookie: 'tp_rt=RT1' } });
    expect((await handleAuth(cross, env)).status).toBe(403);
  });

  it('logout clears cookies; unknown actions 404', async () => {
    const r = await handleAuth(new Request(`${base}/logout`, { method: 'POST' }), env);
    expect(cookieVal(r, 'tp_rt')).toBe('');
    expect((await handleAuth(new Request(`${base}/nope`), env)).status).toBe(404);
  });

  it('omits Secure on plain-http localhost', async () => {
    const r = await handleAuth(new Request('http://localhost:5173/api/auth/start'), env);
    expect(setCookies(r)[0]).not.toContain('Secure');
  });
});
