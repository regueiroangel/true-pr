/**
 * Tests, builds and publishes True PR in one go:  npm run release
 * The Hevy client ID and secret are read from .env and uploaded as Worker secrets. They are never printed.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseEnv } from 'node:util';

const KEYS = ['HEVY_CLIENT_ID', 'HEVY_CLIENT_SECRET'];

function run(cmd, args) {
  console.log(`\n> ${[cmd, ...args].join(' ')}`);
  return spawnSync(cmd, args, { stdio: 'inherit' }).status === 0;
}
function stop(message) {
  console.error(`\n${message}`);
  process.exit(1);
}

const env = existsSync('.env') ? parseEnv(readFileSync('.env', 'utf8')) : {};
const missing = KEYS.filter((k) => !env[k]);
if (missing.length) stop(`Missing in .env: ${missing.join(', ')}. Copy them from https://developers.hevy.com/apps`);

const who = spawnSync('npx', ['wrangler', 'whoami', '--json'], { encoding: 'utf8' });
if (who.status !== 0 || /"loggedIn":\s*false/.test(who.stdout)) stop('Not signed in to Cloudflare. Run: npx wrangler login');

if (!run('npm', ['test']) || !run('npm', ['run', 'build'])) stop('Not published: fix the errors above first.');

const dir = mkdtempSync(join(tmpdir(), 'true-pr-'));
let published = false;
try {
  const file = join(dir, 'secrets.json');
  writeFileSync(file, JSON.stringify(Object.fromEntries(KEYS.map((k) => [k, env[k]]))), { mode: 0o600 });
  published = run('npx', ['wrangler', 'deploy', '--secrets-file', file]);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
if (!published) stop('Not published: Cloudflare rejected it, see above.');

console.log('\nPublished. Checking the live site…');
for (let i = 0; i < 6; i++) {
  if (run('node', ['scripts/smoke.mjs'])) process.exit(0);
  console.log('A new domain can take a few minutes. Trying again in 20 seconds…');
  await new Promise((r) => setTimeout(r, 20_000));
}
stop('Published, but some checks still fail. Run "npm run smoke" again in a few minutes.');
