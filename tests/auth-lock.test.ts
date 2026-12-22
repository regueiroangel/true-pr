import { afterEach, describe, expect, it, vi } from 'vitest';

afterEach(() => vi.unstubAllGlobals());

describe('token refresh across tabs', () => {
  // Each refresh token works once, so two tabs must not refresh at the same time.
  it('asks for the session while holding a browser-wide lock', async () => {
    const order: string[] = [];
    vi.stubGlobal('navigator', {
      locks: {
        request: async (name: string, fn: () => Promise<unknown>) => {
          order.push(`lock ${name}`);
          const r = await fn();
          order.push('unlock');
          return r;
        },
      },
    });
    vi.stubGlobal('fetch', async () => {
      order.push('fetch');
      return new Response(JSON.stringify({ access_token: 'AT', expires_at: Date.now() + 3_600_000, username: null }));
    });
    const { getAccessToken } = await import('../src/lib/auth');
    expect(await getAccessToken(true)).toBe('AT');
    expect(order).toEqual(['lock truepr-auth', 'fetch', 'unlock']);
  });
});
