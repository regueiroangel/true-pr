import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { connect, history, pretendHevy, reopen, split, workout } from './hevy';

const nav = (page: Page, name: string) => page.getByRole('navigation').getByRole('link', { name }).click();

/** Shows the workouts around the change found. They are already there where the screen has room for them. */
const openProof = async (page: Page) => {
  const question = page.getByRole('button', { name: /^Is \d+ \w+ right\?$/ });
  if ((await question.getAttribute('aria-expanded')) !== 'true') await question.click();
  await expect(page.locator('.logbook')).toBeVisible();
};

/** Fails the test if the page logs an error or scrolls sideways. */
test.beforeEach(async ({ page }, info) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && !/status of (401|503)/.test(m.text()) && errors.push(m.text()));
  info.annotations.push({ type: 'errors', description: '' });
  (page as Page & { errors?: string[] }).errors = errors;
});
test.afterEach(async ({ page }) => {
  expect((page as Page & { errors?: string[] }).errors).toEqual([]);
  if (page.url().startsWith('http')) expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), 'sideways scroll').toBeLessThanOrEqual(1);
});

test.describe('without an account', () => {
  test('sample data: from the welcome page to split records', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Try with sample data' }).click();
    await expect(page.getByRole('heading', { name: /Did you change gyms around/ })).toBeVisible();
    await expect(page.getByText(/so it was the machines, not you/)).toBeVisible();
    await page.getByRole('button', { name: 'Split my history' }).click();
    const card = page.getByRole('listitem').filter({ has: page.getByRole('heading', { name: 'T Bar Row' }) });
    await expect(card).toContainText(/Old gym32\.5 kg.*New gymTo beat now12\.5 kg/);
  });
  test('says what happened when access is declined', async ({ page }) => {
    await page.goto('/#/?auth_error=access_denied');
    await expect(page.getByRole('alert')).toContainText('You declined access');
  });
  test('privacy notice, and addresses that do not exist', async ({ page }) => {
    await page.goto('/#/privacy');
    await expect(page.getByRole('heading', { level: 1, name: 'Privacy' })).toBeVisible();
    await page.goto('/#/exercise/%');
    await expect(page.getByRole('link', { name: 'Connect with Hevy' })).toBeVisible();
  });
});

test.describe('connected', () => {
  test('imports every page, even when one fails once, and only reads', async ({ page, context }) => {
    const hevy = await pretendHevy(context, { failOnce: new Set([3]) });
    await connect(page);
    await expect(page.getByText('Imported 60 workouts')).toBeVisible();
    expect(hevy.requests.every((r) => r.startsWith('GET '))).toBe(true);
  });

  test('machines get a record per gym; a barbell has one everywhere', async ({ page, context }) => {
    await pretendHevy(context);
    await connect(page);
    await split(page);
    const poster = (name: string) => page.getByRole('listitem').filter({ has: page.getByRole('heading', { name, exact: true }) });
    const machines = page.getByRole('region', { name: 'Machines and cables' });
    const free = page.getByRole('region', { name: 'Free weights' });
    await expect(machines.getByRole('listitem').filter({ hasText: 'T Bar Row' })).toContainText(/Iron House.*Basic-FitTo beat now/);
    await expect(free.getByRole('listitem').filter({ hasText: 'Bench Press (Barbell)' })).toContainText('Any gym');
    // One gym at a time.
    await page.getByRole('button', { name: 'Iron House' }).click();
    await expect(machines).not.toContainText('Basic-Fit');
    await expect(poster('Bench Press (Barbell)')).toBeVisible();
    await expect(page.getByText('1 assisted exercise is not shown')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Pull Up (Assisted)' })).toHaveCount(0);

    await nav(page, 'Compare');
    await expect(page.getByRole('heading', { name: 'Different machines, so an estimate' })).toBeVisible();
    await expect(page.locator('.compare-grid')).toContainText(/≈ [+−-]?\d/);
    await page.getByLabel('Exercise').selectOption({ label: 'Bench Press (Barbell)' });
    await expect(page.getByRole('heading', { name: 'Comparable as logged' })).toBeVisible();
  });

  const PALETTE = ['rgb(31, 75, 255)', 'rgb(222, 42, 23)', 'rgb(255, 194, 26)'];
  const fieldColors = (page: Page, selector: string) => page.locator(selector).evaluateAll((l) => l.map((e) => getComputedStyle(e).backgroundColor));
  /** Before June, a third gym whose machines show half as much as Iron House. */
  const three = () =>
    history().map((w) => (w.start_time < '2026-06-01' ? { ...w, exercises: w.exercises.map((e) => (e.exercise_template_id === 'BENCH' ? e : { ...e, sets: e.sets.map((x) => ({ ...x, weight_kg: x.weight_kg! / 2 })) })) } : w));

  test('someone with one gym more than the change found adds it, with its day', async ({ page, context }) => {
    await pretendHevy(context);
    await connect(page);
    await expect(page.getByLabel('Since')).toHaveValue(/^2026-09-/);
    await page.getByLabel('Now you train at').fill('Basic-Fit');
    await page.getByLabel('Before, you trained at').fill('Iron House');
    await page.getByRole('button', { name: 'Add an earlier gym' }).click();
    // The new gym comes first, and takes what is typed.
    await expect(page.getByLabel('First you trained at')).toBeFocused();
    await page.keyboard.type('Campus');
    await page.getByRole('button', { name: 'Split my history' }).click();
    // What is missing is said on the gym that lacks it.
    await expect(page.getByRole('group', { name: 'Iron House' }).getByRole('alert')).toHaveText('Add your first day here. A rough date is fine.');
    await expect(page.getByLabel('Since: first day at Iron House')).toBeFocused();
    await page.getByLabel('Since: first day at Iron House').fill('2026-06-01');
    await page.getByRole('button', { name: 'Split my history' }).click();
    await nav(page, 'Gyms');
    await expect(page.locator('.gymcard h2')).toHaveText(['Campus', 'Iron House', 'Basic-Fit']);
    expect(await fieldColors(page, '.gymcard')).toEqual(PALETTE);
    await expect(page.locator('.rule-desc')).toHaveText(['Any time before to 31 May 2026', '1 Jun 2026 to 7 Sep 2026', '8 Sep 2026 to now']);
    await expect(page.getByRole('heading', { name: /Did you change gyms/ })).toHaveCount(0);
    await expect(page.getByText(/without a gym/)).toHaveCount(0);
  });

  test('two changes found: three gyms in order, blue, red and yellow, and saved in those colours', async ({ page, context }) => {
    await pretendHevy(context, { workouts: three() });
    await connect(page);
    await expect(page.getByRole('heading', { name: /^Did you change gyms around \d+ Jun and \d+ Sep 2026\?$/ })).toBeVisible();
    expect(await fieldColors(page, '.gymfield')).toEqual(PALETTE);
    await page.getByLabel('First you trained at').fill('Campus');
    await page.getByLabel('Then you moved to').fill('Iron House');
    await page.getByLabel('Now you train at').fill('Basic-Fit');
    // Each question opens the workouts around its own day.
    const question = page.getByRole('button', { name: /^Is \d+ Jun right\?$/ });
    if ((await question.getAttribute('aria-expanded')) !== 'true') await question.click();
    await expect(page.locator('.logbook-band')).toHaveText([/^Campus/, /^Iron House/]);
    await page.getByRole('button', { name: 'Split my history' }).click();
    await nav(page, 'Gyms');
    await expect(page.locator('.gymcard h2')).toHaveText(['Campus', 'Iron House', 'Basic-Fit']);
    expect(await fieldColors(page, '.gymcard')).toEqual(PALETTE);
    await expect(page.getByRole('heading', { name: /Did you change gyms/ })).toHaveCount(0);
  });

  test('a gym left without a name says what happens to its workouts, and the others keep the colours shown', async ({ page, context }) => {
    await pretendHevy(context, { workouts: three() });
    await connect(page);
    await page.getByLabel('Then you moved to').fill('Iron House');
    await page.getByLabel('Now you train at').fill('Basic-Fit');
    await expect(page.getByRole('group', { name: 'First gym' })).toContainText(/Without a name, these \d+ workouts stay without a gym\./);
    await page.getByRole('button', { name: 'Split my history' }).click();
    await nav(page, 'Gyms');
    await expect(page.locator('.gymcard')).toHaveCount(2);
    expect(await fieldColors(page, '.gymcard')).toEqual(PALETTE.slice(1));
    await expect(page.locator('.rule-desc').first()).toHaveText(/^\d+ Jun 2026 to \d+ Sep 2026/);
    await expect(page.getByRole('link', { name: /See the \d+ without a gym/ })).toBeVisible();
    await expect(page.getByRole('heading', { name: /Did you change gyms/ })).toHaveCount(0);
  });

  test('a change that was not one is taken out, put back, and never asked again', async ({ page, context }) => {
    await pretendHevy(context, { workouts: three() });
    await connect(page);
    await page.getByLabel('Then you moved to').fill('Iron House');
    const question = page.getByRole('button', { name: /^Is \d+ Jun right\?$/ });
    await question.click();
    await page.getByRole('button', { name: /^I did not change gyms around \d+ Jun 2026$/ }).click();
    await expect(page.locator('.gymfield')).toHaveCount(2);
    await expect(page.getByLabel('Before, you trained at')).toHaveValue('Iron House');
    await page.getByRole('button', { name: 'Put it back' }).click();
    await expect(page.locator('.gymfield')).toHaveCount(3);
    await expect(page.getByLabel('Then you moved to')).toHaveValue('Iron House');
    await question.click();
    await page.getByRole('button', { name: /^I did not change gyms around \d+ Jun 2026$/ }).click();
    // The last one: never moved at all.
    await page.getByRole('button', { name: 'No, same gym' }).click();
    await expect(page.getByRole('heading', { name: 'Where do you train?' })).toBeVisible();
    await expect(page.getByLabel('You train at')).toHaveValue('Iron House');
    await page.getByRole('button', { name: 'Save gym' }).click();
    await nav(page, 'Gyms');
    await expect(page.locator('.gymcard')).toHaveCount(1);
    await expect(page.locator('.rule-desc')).toHaveText('Any time before to now');
    await expect(page.getByRole('heading', { name: /Did you change gyms/ })).toHaveCount(0);
  });

  test('back at an earlier gym: one name, one colour, two stretches', async ({ page, context }) => {
    const at = (date: string, moved: boolean) => workout('w1', moved ? '2026-12-01' : '2026-01-01').exercises.map((e) => ({ ...e, date }));
    const workouts = history(66).map((w) => ({ ...w, exercises: at(w.start_time, w.start_time < '2026-06-15' || w.start_time >= '2026-09-08') }));
    await pretendHevy(context, { workouts });
    await connect(page);
    await page.getByLabel('Now you train at').fill('Home');
    await expect(page.getByLabel('First you trained at')).toHaveValue('Home');
    await page.getByLabel('Then you moved to').fill('Away');
    expect(await fieldColors(page, '.gymfield')).toEqual([PALETTE[0], PALETTE[1], PALETTE[0]]);
    await page.getByRole('button', { name: 'Split my history' }).click();
    await nav(page, 'Gyms');
    await expect(page.locator('.gymcard h2')).toHaveText(['Home', 'Away']);
    await expect(page.locator('.rule')).toHaveCount(3);
  });

  test('split logbook nudges the move day, and a rough typed date offers a one-tap correction', async ({ page, context }) => {
    await pretendHevy(context);
    await connect(page);
    const since = page.getByLabel('Since');
    const found = await since.inputValue();
    await openProof(page);
    const radios = page.locator('.logbook input[type=radio]');
    await radios.first().check();
    await expect(since).not.toHaveValue(found);
    // A date out of reach is said where it is.
    await page.getByLabel('Before, you trained at').fill('Iron House');
    await page.getByLabel('Now you train at').fill('Basic-Fit');
    await since.fill('2027-03-01');
    await page.getByRole('button', { name: 'Split my history' }).click();
    await expect(page.getByRole('alert')).toHaveText('That day has not come yet.');

    // Type a date 18 days too late; Gyms should offer a one-tap boundary fix.
    await since.fill('2026-09-26');
    await page.getByRole('button', { name: 'Split my history' }).click();
    await nav(page, 'Gyms');
    await expect(page.getByRole('heading', { name: /Did you move to Basic-Fit on \d+ Sep 2026, not 26 Sep 2026\?/ })).toBeVisible();
    await page.getByRole('button', { name: /^Use \d+ Sep 2026$/ }).click();
    await expect(page.getByRole('heading', { name: /Did you move to Basic-Fit/ })).toHaveCount(0);
  });

  test('on a phone the logbook opens between its gyms and fits whole, and a tap on a row moves the seam', async ({ page, context }) => {
    await pretendHevy(context);
    await page.setViewportSize({ width: 360, height: 780 });
    await connect(page);
    await openProof(page);
    const logbook = page.locator('.logbook');
    await expect(logbook.getByRole('columnheader', { name: /Bench Press/ })).toContainText('Free weight');
    const cut = await logbook.locator('td, thead th').evaluateAll((cells) =>
      cells.filter((c) => {
        const text = document.createRange();
        text.selectNodeContents(c);
        const box = text.getBoundingClientRect();
        return !c.querySelector('.sr-only') && (box.right > c.getBoundingClientRect().right + 0.5 || box.right > 360);
      }).map((c) => c.textContent),
    );
    expect(cut).toEqual([]);
    // Every weight sits under the name of its machine.
    const lefts = (selector: string) => logbook.locator(selector).evaluateAll((cells) => cells.map((c) => Math.round(c.getBoundingClientRect().left)));
    expect(await lefts('.logbook-row:nth-child(2) > td')).toEqual(await lefts('thead th'));
    for (const row of await logbook.locator('.logbook-row').all()) expect((await row.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    const top = async (l: Locator) => (await l.boundingBox())!.y;
    expect(await top(page.getByLabel('Before, you trained at'))).toBeLessThan(await top(logbook));
    expect(await top(logbook)).toBeLessThan(await top(page.getByLabel('Now you train at')));

    await page.getByLabel('Before, you trained at').fill('Iron House');
    await page.getByLabel('Now you train at').fill('Basic-Fit');
    await expect(logbook.locator('.logbook-band')).toHaveText([/^Iron House/, /^Basic-Fit/]);
    // Not the radio: the weights of the second workout.
    await logbook.locator('.logbook-row').nth(1).locator('td').last().click();
    await expect(logbook.getByRole('radio').nth(1)).toBeChecked();
    await expect(logbook.locator('tbody tr').nth(2)).toHaveText(/^Basic-Fit/);
    // The arrow keys go on from there.
    await logbook.getByRole('radio').nth(1).press('ArrowDown');
    await expect(logbook.getByRole('radio').nth(2)).toBeChecked();
    await expect(logbook.getByRole('radio').nth(2)).toBeFocused();
  });

  test('three gyms, the last one yellow: every name fits its box, on any screen, and every state is accessible', async ({ page, context }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await pretendHevy(context, { workouts: three() });
    await connect(page);
    const check = async (where: string) => {
      const { violations } = await new AxeBuilder({ page }).analyze();
      expect(violations.map((v) => `${where} ${v.id}: ${v.nodes.map((n) => n.target).join(' | ')}`)).toEqual([]);
    };
    for (const width of [360, 390, 821, 900, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      const out = await page.locator('.gymfield input, .gymfield button, .seam button').evaluateAll((l) => l.filter((e) => {
        const [a, b] = [e.getBoundingClientRect(), (e.closest('.gymfield') ?? document.body).getBoundingClientRect()];
        return a.left < b.left - 0.5 || a.right > b.right + 0.5 || a.height < 44;
      }).map((e) => e.outerHTML.slice(0, 80)));
      expect(out, `at ${width}px`).toEqual([]);
    }
    await page.getByRole('button', { name: 'Split my history' }).click();
    await check('names missing');
    await page.setViewportSize({ width: 360, height: 780 });
    await page.getByRole('button', { name: /^Is \d+ Sep right\?$/ }).click();
    await check('proof open or closed on a phone');
    await page.getByLabel('First you trained at').fill('Campus');
    await page.getByLabel('Then you moved to').fill('Iron House');
    await page.getByLabel('Now you train at').fill('Basic-Fit');
    await page.getByRole('button', { name: 'Split my history' }).click();
    for (const path of ['records', 'next', 'compare', 'gyms', 'workouts']) {
      await page.goto(`/#/${path}`);
      await page.getByRole('heading', { level: 1 }).waitFor();
      // A name this short stays on one line in every list of gyms.
      expect(await page.locator('.gymselect').evaluateAll((l) => l.map((e) => e.getBoundingClientRect().height).filter((h) => h > 48)), path).toEqual([]);
      await check(path);
    }
  });

  test('the colour of a gym is chosen by name, and two gyms never share one', async ({ page, context }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await pretendHevy(context);
    await connect(page);
    await split(page);
    await nav(page, 'Gyms');
    const edit = async (name: string) => page.locator('.gymcard').filter({ has: page.getByRole('heading', { name }) }).getByRole('button', { name: 'Edit' }).click();
    await edit('Basic-Fit');
    await expect(page.getByRole('radio', { name: 'Red' })).toBeChecked();
    for (const color of ['Yellow', 'Pink', 'Blue']) {
      await page.getByRole('radio', { name: color, exact: true }).check();
      const { violations } = await new AxeBuilder({ page }).analyze();
      expect(violations.map((v) => `${color} ${v.id}`)).toEqual([]);
    }
    await expect(page.getByText('Iron House has this colour now. When you save, they swap.')).toBeVisible();
    await page.getByRole('button', { name: 'Save gym' }).click();
    expect(await fieldColors(page, '.gymcard')).toEqual([PALETTE[1], PALETTE[0]]);
    // Cancelling leaves nothing behind.
    await edit('Basic-Fit');
    await page.getByLabel('Name', { exact: true }).fill('Something else');
    await page.getByRole('radio', { name: 'Yellow' }).check();
    await page.getByRole('button', { name: 'Cancel' }).click();
    await edit('Basic-Fit');
    await expect(page.getByLabel('Name', { exact: true })).toHaveValue('Basic-Fit');
    await expect(page.getByRole('radio', { name: 'Blue', exact: true })).toBeChecked();
  });

  const gyms = [
    { id: 'a', name: 'Iron House', color: '#FFC21A' },
    { id: 'b', name: 'Basic-Fit', color: '#FF9EC7' },
  ];
  const always = [{ id: 'r', gymId: 'a', from: null, to: null, createdAt: 1 }];
  const at = (moved: (i: number) => boolean) => history().map((w, i) => ({ ...w, exercises: workout(w.id, moved(i) ? '2026-12-01' : '2026-01-01').exercises }));
  for (const [kind, workouts, setup, heading] of [
    ['move', history(), { gyms: gyms.slice(0, 1), rules: always }, /^Did you change gyms around/],
    ['date', history(), { gyms, rules: [{ ...always[0], to: '2026-09-25' }, { id: 's', gymId: 'b', from: '2026-09-26', to: null, createdAt: 2 }] }, /^Did you move to Basic-Fit on/],
    ['recent', at((i) => i < 2), { gyms: gyms.slice(0, 1), rules: always }, /^Your last 2 workouts look like another gym/],
    ['visit', at((i) => i === 20), { gyms: gyms.slice(0, 1), rules: always }, /looks like a visit to another gym/],
  ] as const) {
    test(`the question about a ${kind} fits a small phone and is accessible`, async ({ page, context }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.setViewportSize({ width: 360, height: 780 });
      await pretendHevy(context, { workouts });
      await connect(page);
      await page.evaluate((over) => {
        const base = { version: 1, equipment: [], routines: [], merges: {}, overrides: {}, ignored: [], unit: 'kg', includeWarmups: false };
        localStorage['truepr.config.v1'] = JSON.stringify({ ...base, ...over });
      }, setup);
      await reopen(page, '/#/gyms');
      await expect(page.getByRole('heading', { name: heading })).toBeVisible();
      await expect(page.locator('.logbook')).toBeVisible();
      const { violations } = await new AxeBuilder({ page }).analyze();
      expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' | ')}`)).toEqual([]);
    });
  }

  for (const [first, count] of [['2025-09-20', 105], ['2025-11-05', 75], ['2022-01-20', 400]] as const) {
    test(`the months under the history do not overlap: ${count} workouts from ${first}`, async ({ page, context }) => {
      const workouts = Array.from({ length: count }, (_, i) => workout(`w${i}`, new Date(Date.parse(first) + i * 4 * 86_400_000).toISOString().slice(0, 10))).reverse();
      await pretendHevy(context, { workouts });
      await page.setViewportSize({ width: 360, height: 800 });
      await connect(page);
      await nav(page, 'Gyms');
      await page.locator('.strip figcaption > span').first().waitFor();
      const labels = await page.locator('.strip figcaption > span').evaluateAll((l) => l.map((e) => ({ text: e.textContent, left: e.getBoundingClientRect().left, right: e.getBoundingClientRect().right })));
      expect(labels.length).toBeGreaterThan(3);
      labels.forEach((l, i) => expect(l.right, `${l.text} runs into the next month`).toBeLessThan(labels[i + 1]?.left ?? 360));
    });
  }

  test('on a phone, translated months do not overlap and dates stay inside their card', async ({ page, context }) => {
    await pretendHevy(context);
    await page.setViewportSize({ width: 360, height: 800 });
    await connect(page);
    await split(page);
    await nav(page, 'Gyms');
    const months = page.locator('.strip figcaption > span');
    await months.first().waitFor();
    await expect(page.locator('.strip figcaption')).toHaveAttribute('translate', 'no');
    const boxes = await months.evaluateAll((l) => {
      for (const e of l) e.firstChild!.textContent = 'Septiembre de 2026';
      return l.map((e) => e.getBoundingClientRect()).map((b) => ({ left: b.left, right: b.right }));
    });
    boxes.forEach((b, i) => expect(b.right).toBeLessThanOrEqual((boxes[i + 1]?.left ?? 360) + 0.5));
    await expect(page.locator('.rule input[type=date]').first()).toBeVisible();
    const inside = await page.locator('.rule input[type=date]').evaluateAll((l) => l.map((e) => e.getBoundingClientRect().right <= e.closest('.rule')!.getBoundingClientRect().right - 20 && getComputedStyle(e).appearance === 'none' && e.scrollWidth <= e.clientWidth));
    expect(inside).toEqual([true, true, true, true]);
  });

  test('the difference index measures how far apart two gyms are', async ({ page, context }) => {
    await pretendHevy(context);
    await connect(page);
    await split(page);
    await nav(page, 'Compare');
    const section = page.getByRole('region', { name: 'Gym index' });
    await expect(section).toContainText('On a typical machine, 100 kg at Iron House take the same effort as about');
    const row = section.getByRole('listitem').filter({ hasText: 'T Bar Row' });
    const value = async () => Number(await row.locator('strong').innerText());
    const there = await value();
    expect(there).toBeGreaterThan(25);
    expect(there).toBeLessThan(60);
    await page.getByRole('button', { name: 'Swap' }).click();
    await expect(section).toContainText('100 kg at Basic-Fit');
    expect((there / 100) * ((await value()) / 100)).toBeCloseTo(1, 1);
    await section.getByRole('button', { name: 'Lat Pulldown (Cable)' }).click();
    await expect(page.getByLabel('Exercise')).toHaveValue('PULL');
  });

  test('Compare opens on the index: both fields, what they say and the first machine, on one screen', async ({ page, context }) => {
    await pretendHevy(context, { workouts: three() });
    await connect(page);
    await page.getByLabel('First you trained at').fill('Campus');
    await page.getByLabel('Then you moved to').fill('Iron House');
    await page.getByLabel('Now you train at').fill('Basic-Fit');
    await page.getByRole('button', { name: 'Split my history' }).click();
    await page.getByRole('button', { name: 'Dismiss' }).click();
    for (const [width, height] of [[360, 780], [390, 844], [820, 1100], [1280, 720]]) {
      await page.setViewportSize({ width, height });
      await page.goto('/#/records');
      await nav(page, 'Compare');
      await expect(page.locator('.index-num')).toHaveCount(2);
      const bar = (await page.getByRole('navigation').boundingBox())!;
      // On a phone the pages are at the bottom, over the page.
      const end = bar.y > height / 2 ? bar.y : height;
      const bottom = async (l: Locator) => l.evaluate((e) => e.getBoundingClientRect().bottom);
      const at = `${width} × ${height}`;
      expect(await bottom(page.locator('.index-pair')), `fields at ${at}`).toBeLessThan(end * 0.75);
      expect(await bottom(page.locator('.index-say')), `sentence at ${at}`).toBeLessThan(end);
      expect(await bottom(page.locator('.forest li').first().locator('.forest-value')), `first machine at ${at}`).toBeLessThan(end);
      const pickers = await page.locator('.index-pair .gymselect').evaluateAll((l) => l.map((e) => e.getBoundingClientRect().top));
      expect(await bottom(page.getByRole('button', { name: 'Swap' })), `Swap clear of the pickers at ${at}`).toBeLessThan(Math.min(...pickers));
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), `sideways scroll at ${at}`).toBeLessThanOrEqual(1);
    }
  });

  test('with three gyms Compare starts at the last move, shows every gym, and never the same one twice', async ({ page, context }) => {
    await pretendHevy(context, { workouts: three() });
    await connect(page);
    await page.getByLabel('First you trained at').fill('Campus');
    await page.getByLabel('Then you moved to').fill('Iron House');
    await page.getByLabel('Now you train at').fill('Basic-Fit');
    await page.getByRole('button', { name: 'Split my history' }).click();
    await nav(page, 'Compare');
    const chosen = (side: string) => page.getByLabel(`Gym ${side}`).locator('option:checked');
    const pair = async (a: string, b: string) => {
      await expect(chosen('A')).toHaveText(a);
      await expect(chosen('B')).toHaveText(b);
    };
    await pair('Iron House', 'Basic-Fit');
    const others = page.getByRole('group', { name: /100 kg at each gym/ }).getByRole('button');
    await expect(others).toHaveText([/^Campus\s*\d+$/, /^Iron House\s*\d+$/]);
    await expect(others.nth(1)).toHaveAttribute('aria-pressed', 'true');
    await others.nth(0).click();
    await pair('Campus', 'Basic-Fit');
    await expect(page.locator('.index-num').last()).toHaveText((await others.nth(0).innerText()).match(/\d+$/)![0]);
    // Choosing the gym of the other side turns the pair around.
    await page.getByLabel('Gym B').selectOption({ label: 'Campus' });
    await pair('Basic-Fit', 'Campus');
    await page.getByRole('button', { name: 'Swap' }).click();
    await pair('Campus', 'Basic-Fit');
  });

  test('Records opens with the index of the gyms, which leads to each machine', async ({ page, context }) => {
    await pretendHevy(context);
    await connect(page);
    await split(page);
    const index = page.getByRole('region', { name: 'Gym index' });
    await expect(index).toContainText(/Iron House 100 kg feels like Basic-Fit \d+ kg/);
    const value = await index.locator('strong').last().innerText();
    await index.getByRole('link').click();
    await expect(page.getByLabel('Gym A')).toHaveValue(/./);
    await expect(page.locator('.index-num').last()).toHaveText(value.replace(/\D/g, ''));
  });

  test('estimates how two machines compare and puts the history on one scale', async ({ page, context }) => {
    await pretendHevy(context);
    await connect(page);
    await split(page);
    await page.goto('/#/exercise/ROW');
    const scale = page.locator('.scale');
    await expect(scale).toContainText('is about');
    await scale.getByLabel(/^Weight/).fill('30');
    await expect(scale).toContainText(/is about [\d.]+ kg at Basic-Fit/);
    await scale.getByRole('button', { name: /as if at Basic-Fit/ }).click();
    await expect(page.getByRole('button', { name: 'As if at Basic-Fit', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByText('The dashed line is the weight you logged')).toBeVisible();
    await scale.getByRole('button', { name: 'Forget this estimate' }).click();
    await expect(page.getByRole('button', { name: 'As if at Basic-Fit', exact: true })).toHaveCount(0);
  });

  test('Next lists sets that would be records at the gym you choose', async ({ page, context }) => {
    await pretendHevy(context);
    await connect(page);
    await split(page);
    await nav(page, 'Next');
    await expect(page.getByRole('heading', { level: 1, name: 'What to beat at Basic-Fit' })).toBeVisible();
    const row = page.locator('.goals > li').filter({ hasText: 'T Bar Row' });
    await expect(row.locator('.targets li')).toHaveCount(2);
    await page.getByLabel('Gym').selectOption({ label: 'Iron House' });
    await expect(page.getByRole('heading', { level: 1, name: 'What to beat at Iron House' })).toBeVisible();
  });

  test('a new workout arrives on reopening, at the gym its hashtag says', async ({ page, context }) => {
    const hevy = await pretendHevy(context);
    await connect(page);
    await split(page);
    const row = workout('x1', '2026-12-20').exercises[0];
    hevy.events = [workout('x1', '2026-12-20', { title: 'Trip', description: 'away #IronHouse', exercises: [{ ...row, sets: [{ index: 0, type: 'normal', weight_kg: 99, reps: 5 }] }] })];
    await reopen(page);
    await expect(page.getByText('New from Hevy: Trip at Iron House. 1 record.')).toBeVisible();
  });

  test('a choice by hand wins, and Gyms says where new workouts go', async ({ page, context }) => {
    await pretendHevy(context);
    await connect(page);
    await split(page);
    await page.getByLabel('Gym of the last workout').selectOption({ label: 'Iron House' });
    await expect(page.getByText('Set by hand')).toBeVisible();
    await nav(page, 'Gyms');
    await expect(page.locator('.gymcard').filter({ hasText: 'Basic-Fit' })).toContainText('New ones go here');
    await page.getByRole('link', { name: /See all 60 workouts/ }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Every workout and its gym' })).toBeVisible();
  });

  test('makes a picture to share', async ({ page, context }) => {
    await pretendHevy(context);
    await connect(page);
    await split(page);
    await page.goto('/#/exercise/ROW');
    await page.getByRole('button', { name: 'Share' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Show gym names').uncheck();
    const download = page.waitForEvent('download');
    await dialog.getByRole('button', { name: 'Save picture' }).click();
    expect((await download).suggestedFilename()).toBe('true-pr-t-bar-row.png');
  });

  test('three gyms, in pounds', async ({ page, context }) => {
    await pretendHevy(context);
    await connect(page);
    await split(page);
    await nav(page, 'Gyms');
    await page.getByLabel('Gym name').fill('Hotel');
    await page.getByRole('button', { name: 'Add gym' }).click();
    await page.goto('/#/records');
    await page.getByLabel('Gym of the last workout').selectOption({ label: 'Hotel' });
    await nav(page, 'Settings');
    await page.getByRole('button', { name: 'lbs' }).click();
    await page.goto('/#/exercise/ROW');
    await expect(page.locator('.field')).toHaveCount(3);
    await expect(page.locator('.field').first()).toContainText('lbs');
    await page.getByRole('button', { name: 'Share' }).click();
    await expect(page.getByRole('dialog').getByRole('img')).toHaveAttribute('aria-label', /lbs at Iron House, .* lbs at Basic-Fit, .* lbs at Hotel/);
  });

  test('every page passes the automatic accessibility checks', async ({ page, context }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/');
    const check = async () => {
      const { violations } = await new AxeBuilder({ page }).analyze();
      expect(violations.map((v) => `${page.url()} ${v.id}: ${v.nodes.map((n) => n.target).join(' | ')}`)).toEqual([]);
    };
    await check();
    await pretendHevy(context);
    await connect(page);
    await check();
    await split(page);
    for (const path of ['records', 'next', 'exercise/ROW', 'compare', 'gyms', 'workouts', 'settings', 'privacy']) {
      await page.goto(`/#/${path}`);
      await page.getByRole('heading', { level: 1 }).waitFor();
      await check();
    }
  });

  test('revoked in Hevy: imported data goes, typed gyms stay', async ({ page, context }) => {
    const hevy = await pretendHevy(context);
    await connect(page);
    await split(page);
    hevy.connected = false;
    await reopen(page);
    await expect(page.getByText('Your Hevy connection ended')).toBeVisible();
    expect(await page.evaluate(() => JSON.parse(localStorage['truepr.config.v1']).gyms.length)).toBe(2);
  });

  test('no workouts, then one', async ({ page, context }) => {
    const hevy = await pretendHevy(context, { workouts: [] });
    await page.goto('/#/sync');
    await expect(page.getByText('your Hevy account has no workouts yet')).toBeVisible();
    hevy.workouts = history(1);
    await reopen(page, '/#/sync');
    await page.getByLabel('You train at').fill('Solo');
    await page.getByRole('button', { name: 'Save gym' }).click();
    await expect(page.getByText(/^First time here for/)).toBeVisible();
    await nav(page, 'Next');
    await expect(page.locator('.targets').first()).toBeVisible();
  });

  test('disconnect deletes everything', async ({ page, context }) => {
    await pretendHevy(context);
    await connect(page);
    await split(page);
    page.once('dialog', (d) => d.accept());
    await nav(page, 'Settings');
    await page.getByRole('button', { name: 'Disconnect and delete my data' }).click();
    await expect(page.getByText('Disconnected.')).toBeVisible();
    expect(await page.evaluate(() => localStorage.length)).toBe(0);
  });
});

test.describe('without a connection', () => {
  test.use({ serviceWorkers: 'allow' });
  test('opens without a connection after the first visit', async ({ page, context, browserName }) => {
    test.skip(browserName !== 'chromium', 'Playwright can only cut the connection of a service worker in Chromium');
    const hevy = await pretendHevy(context);
    await connect(page);
    await split(page);
    await expect.poll(() => page.evaluate(async () => (await (await caches.open('true-pr-1')).keys()).filter((r) => /\.(js|css|woff2)$/.test(r.url)).length)).toBeGreaterThan(2);
    expect(hevy.requests.length).toBeGreaterThan(0);
    await context.unrouteAll();
    await context.setOffline(true);
    (page as Page & { errors?: string[] }).errors = new Array<string>();
    await page.goto('about:blank');
    await page.goto('/#/next');
    await expect(page.getByRole('heading', { level: 1, name: 'What to beat at Basic-Fit' })).toBeVisible();
    await expect(page.locator('.targets').first()).toBeVisible();
    (page as Page & { errors?: string[] }).errors = [];
  });
});
