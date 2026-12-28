/**
 * Checks a deployed True PR from the outside, without signing in:  npm run smoke [-- https://url]
 * It proves the app is served, the security headers are on, sign-in goes to Hevy with the right
 * address, and Hevy accepts the client ID and secret stored in the Worker.
 */
const base = (process.argv[2] ?? 'https://truepr.regueiroangel.tech').replace(/\/+$/, '');
let failed = 0;

async function check(name, fn) {
  try {
    const detail = await fn();
    console.log(`ok    ${name}${detail ? ` (${detail})` : ''}`);
  } catch (e) {
    failed++;
    console.log(`FAIL  ${name}: ${e.cause?.code ?? e.message}`);
  }
}
function must(ok, message) {
  if (!ok) throw new Error(message);
}
const get = (path, init) => fetch(base + path, { redirect: 'manual', signal: AbortSignal.timeout(15_000), ...init });

await check('the app loads', async () => {
  const r = await get('/');
  must(r.status === 200, `HTTP ${r.status}`);
  const html = await r.text();
  const js = html.match(/src="(\/assets\/[^"]+\.js)"/)?.[1];
  must(js, 'no app script in the page');
  const s = await get(js);
  must(s.ok && /javascript/.test(s.headers.get('content-type') ?? ''), `script answered HTTP ${s.status}`);
});

await check('security headers', async () => {
  const h = (await get('/')).headers;
  must(h.get('content-security-policy')?.includes('https://api.hevyapp.com'), 'no Content-Security-Policy');
  must(h.get('x-content-type-options') === 'nosniff', 'no X-Content-Type-Options');
});

for (const file of ['/og.png', '/icon.png', '/site.webmanifest']) {
  await check(file, async () => {
    const r = await get(file);
    must(r.ok && !/html/.test(r.headers.get('content-type') ?? ''), `HTTP ${r.status} ${r.headers.get('content-type')}`);
  });
}

await check('sign-in goes to Hevy', async () => {
  const r = await get('/api/auth/start');
  const to = r.headers.get('location') ?? '';
  must(!to.includes('not_configured'), 'the Worker has no HEVY_CLIENT_ID or HEVY_CLIENT_SECRET');
  must(to.startsWith('https://hevy.com/oauth/authorize?'), `unexpected redirect: ${to || `HTTP ${r.status}`}`);
  const back = new URL(to).searchParams.get('redirect_uri');
  must(back === `${base}/api/auth/callback`, `redirect URI is ${back}`);
  return `returns to ${back}`;
});

await check('Hevy accepts the client ID and secret', async () => {
  // A made-up refresh token: Hevy checks the app's credentials first, then rejects the token.
  const r = await get('/api/auth/session', { method: 'POST', headers: { Cookie: 'tp_rt=smoke-test' } });
  must(r.status !== 502, 'Hevy rejected them, or could not be reached');
  must(r.status === 401, `HTTP ${r.status}`);
});

console.log(failed ? `\n${failed} failed on ${base}` : `\nAll good: ${base}`);
process.exitCode = failed ? 1 : 0;
