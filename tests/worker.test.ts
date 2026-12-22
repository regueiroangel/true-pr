import { describe, expect, it, vi } from 'vitest';
import worker from '../server/worker';

const assets = { fetch: vi.fn(async () => new Response('app')) };
const env = { HEVY_CLIENT_ID: 'cid', HEVY_CLIENT_SECRET: 'csecret', HEVY_REDIRECT_URI: 'https://truepr.example/api/auth/callback', ASSETS: assets };

describe('Cloudflare worker', () => {
  it('runs sign-in for /api/auth/*', async () => {
    const r = await worker.fetch(new Request('https://truepr.example/api/auth/start'), env);
    expect(r.status).toBe(302);
    expect(r.headers.get('location')).toContain('https://hevy.com/oauth/authorize?client_id=cid');
    expect(assets.fetch).not.toHaveBeenCalled();
  });

  it('serves the app for everything else', async () => {
    const r = await worker.fetch(new Request('https://truepr.example/'), env);
    expect(await r.text()).toBe('app');
  });
});
