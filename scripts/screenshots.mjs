/**
 * Takes the pictures of the README from the built app, with the sample data:  npm run build && node scripts/screenshots.mjs [folder]
 */
import { mkdirSync } from 'node:fs';
import { chromium } from '@playwright/test';
import { preview } from 'vite';

const out = process.argv[2] ?? 'docs/screenshots';
mkdirSync(out, { recursive: true });
const server = await preview({ preview: { port: 4180, strictPort: true }, logLevel: 'error' });
const base = 'http://localhost:4180';
const browser = await chromium.launch();

async function shots([welcome, question], viewport, scale, list) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: scale, locale: 'en-GB', timezoneId: 'Europe/Madrid', reducedMotion: 'reduce' });
  const page = await context.newPage();
  // The sample account ends in December 2026: look at it from there.
  await page.clock.setFixedTime(new Date('2026-12-16T12:00:00Z'));
  await page.goto(base);
  await page.evaluate(() => document.fonts.ready);
  await page.clock.runFor(1500).catch(() => undefined);
  await page.waitForTimeout(1200);
  const save = (name) => page.screenshot({ path: `${out}/${name}.png` });
  await save(welcome);
  await page.getByRole('button', { name: 'Try with sample data' }).click();
  await page.getByRole('heading', { name: /Did you change gyms/ }).waitFor();
  await save(question);
  await page.getByRole('button', { name: 'Split my history' }).click();
  await page.getByRole('button', { name: 'Dismiss' }).click();
  for (const [name, path, act] of list) {
    await page.goto(`${base}/#/${path}`);
    await page.waitForTimeout(350);
    if (act) await act(page);
    await page.waitForTimeout(350);
    await save(name);
  }
  await context.close();
}

const top = (selector, pad = 24) => (page) =>
  page.locator(selector).first().evaluate((el, p) => window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - p), pad);
const share = (page) => page.getByRole('button', { name: 'Share' }).click();
const desktop = shots(['0-welcome', '4-question'], { width: 1280, height: 860 }, 1.5, [
  ['1-records', 'records', top('.filters')],
  ['2-exercise', 'exercise/DEMO-TBAR'],
  ['3-compare', 'compare', top('.index')],
  ['5-next', 'next'],
  ['6-scale', 'exercise/DEMO-TBAR', async (page) => {
    await page.getByRole('button', { name: /^Show all my history/ }).click();
    await top('.chart > :first-child', 24)(page);
  }],
  ['7-gyms', 'gyms'],
]);
const phone = shots(['phone-welcome', 'phone-question'], { width: 390, height: 844 }, 2, [
  ['phone-records', 'records', top('.shelf')],
  ['phone-next', 'next'],
  ['phone-exercise', 'exercise/DEMO-TBAR'],
  ['phone-gyms', 'gyms'],
  ['phone-share', 'exercise/DEMO-TBAR', share],
]);
await Promise.all([desktop, phone]);
await browser.close();
await server.close();
