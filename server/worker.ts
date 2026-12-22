/**
 * Cloudflare Worker entry: sign-in under /api/auth/*, everything else is the built app
 * (static assets from dist/). See wrangler.jsonc.
 */
import { handleAuth, type AuthEnv } from './auth';

interface Env extends AuthEnv {
  ASSETS: { fetch: (req: Request) => Promise<Response> };
}

export default {
  fetch(req: Request, env: Env): Promise<Response> {
    if (new URL(req.url).pathname.startsWith('/api/auth/')) return handleAuth(req, env);
    return env.ASSETS.fetch(req);
  },
};
