import { defineConfig, loadEnv, type Plugin, type ViteDevServer } from 'vite';
import react from '@vitejs/plugin-react';
import type { IncomingMessage, ServerResponse } from 'node:http';

/**
 * Local development only:
 *  - /api/auth/*  runs the same serverless function Vercel runs (api/auth/[action].ts).
 *  - /dev-hevy/*  forwards GET requests to api.hevyapp.com adding the personal HEVY_API_KEY
 *                 server-side, so the key never reaches the browser. Not part of the build.
 */
function devBackend(env: Record<string, string>): Plugin {
  return {
    name: 'true-pr-dev-backend',
    apply: 'serve',
    configureServer(server: ViteDevServer) {
      server.middlewares.use(async (req: IncomingMessage, res: ServerResponse, next: () => void) => {
        const url = req.url ?? '';
        try {
          if (url.startsWith('/api/auth/')) {
            const mod = (await server.ssrLoadModule('/api/auth/[action].ts')) as typeof import('./api/auth/[action]');
            const body = req.method === 'POST' ? await readBody(req) : undefined;
            const request = new Request(`http://${req.headers.host}${url}`, {
              method: req.method,
              headers: req.headers as Record<string, string>,
              body,
            });
            const response = await mod.handleAuth(request, env);
            await sendResponse(res, response);
            return;
          }
          if (url.startsWith('/dev-hevy/')) {
            if (!env.HEVY_API_KEY) {
              res.statusCode = 404;
              res.end('HEVY_API_KEY is not set');
              return;
            }
            if (req.method !== 'GET') {
              res.statusCode = 405; // read-only: True PR never writes to Hevy
              res.end();
              return;
            }
            const upstream = await fetch(`https://api.hevyapp.com${url.slice('/dev-hevy'.length)}`, {
              headers: { 'api-key': env.HEVY_API_KEY, Accept: 'application/json' },
            });
            res.statusCode = upstream.status;
            res.setHeader('Content-Type', upstream.headers.get('content-type') ?? 'application/json');
            res.end(Buffer.from(await upstream.arrayBuffer()));
            return;
          }
        } catch (e) {
          console.error('[dev-backend]', (e as Error).message);
          res.statusCode = 500;
          res.end('dev backend error');
          return;
        }
        next();
      });
    },
  };
}

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (c) => (data += c));
    req.on('end', () => resolve(data));
    req.on('error', reject);
  });
}

async function sendResponse(res: ServerResponse, response: Response): Promise<void> {
  res.statusCode = response.status;
  response.headers.forEach((value, key) => {
    if (key.toLowerCase() !== 'set-cookie') res.setHeader(key, value);
  });
  const cookies = response.headers.getSetCookie();
  if (cookies.length) res.setHeader('Set-Cookie', cookies);
  res.end(Buffer.from(await response.arrayBuffer()));
}

export default defineConfig(({ command, mode }) => {
  const env = { ...loadEnv(mode, process.cwd(), ''), ...process.env } as Record<string, string>;
  return {
    plugins: [react(), devBackend(env)],
    define: {
      // Only a boolean reaches the client, never the key.
      __DEV_KEY_AVAILABLE__: JSON.stringify(command === 'serve' && Boolean(env.HEVY_API_KEY)),
    },
    server: { port: 5173, strictPort: true },
    test: {
      environment: 'node',
      include: ['tests/**/*.test.ts'],
    },
  };
});
