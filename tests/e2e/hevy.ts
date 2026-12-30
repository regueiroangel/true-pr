import type { BrowserContext, Page } from '@playwright/test';
import type { HevyExerciseTemplate, HevySet, HevyWorkout } from '../../src/lib/types';

/** A pretend Hevy: same shapes and page sizes as the API (docs/api-notes.md), synthetic data. */
export interface PretendHevy {
  connected: boolean;
  workouts: HevyWorkout[];
  /** What /v1/workouts/events returns. */
  events: HevyWorkout[];
  /** Pages of /v1/workouts that fail once with HTTP 503. */
  failOnce: Set<number>;
  requests: string[];
}

export const TEMPLATES: HevyExerciseTemplate[] = [
  { id: 'ROW', title: 'T Bar Row', type: 'weight_reps', equipment: 'machine', primary_muscle_group: 'upper_back' },
  { id: 'CURL', title: 'Bicep Curl (Cable)', type: 'weight_reps', equipment: 'machine', primary_muscle_group: 'biceps' },
  { id: 'PULL', title: 'Lat Pulldown (Cable)', type: 'weight_reps', equipment: 'machine', primary_muscle_group: 'lats' },
  { id: 'LEGP', title: 'Leg Press (Machine)', type: 'weight_reps', equipment: 'machine', primary_muscle_group: 'quadriceps' },
  { id: 'BENCH', title: 'Bench Press (Barbell)', type: 'weight_reps', equipment: 'barbell', primary_muscle_group: 'chest' },
  { id: 'ASSIST', title: 'Pull Up (Assisted)', type: 'bodyweight_assisted_reps', equipment: 'machine', primary_muscle_group: 'lats' },
];
/** Weight at the old and at the new gym. */
const LOADS: Record<string, [number, number]> = { ROW: [30, 10], CURL: [30, 15], PULL: [60, 35], LEGP: [160, 100], BENCH: [80, 82.5], ASSIST: [40, 20] };
export const MOVE = '2026-09-08';

const set = (index: number, weight_kg: number, reps: number, type = 'normal'): HevySet => ({ index, type, weight_kg, reps });

export function workout(id: string, date: string, over: Partial<HevyWorkout> = {}): HevyWorkout {
  const moved = date >= MOVE ? 1 : 0;
  const start = `${date}T18:00:00+00:00`;
  const n = Number(id.replace(/\D/g, '')) || 0;
  return {
    id,
    title: n % 2 ? 'Pull day' : 'Push day',
    description: null,
    routine_id: n % 2 ? 'r-pull' : 'r-push',
    start_time: start,
    end_time: start,
    updated_at: start,
    exercises: TEMPLATES.map((t, index) => {
      const w = LOADS[t.id][moved] + Math.floor(n / 12) * 2.5;
      return { index, title: t.title, exercise_template_id: t.id, sets: [set(0, w / 2, 10, 'warmup'), set(1, w, 10), set(2, w, 8)] };
    }),
    ...over,
  };
}

export function history(count = 60): HevyWorkout[] {
  return Array.from({ length: count }, (_, i) => workout(`w${i}`, new Date(Date.UTC(2026, 3, 1 + i * 4)).toISOString().slice(0, 10))).reverse();
}

export async function pretendHevy(context: BrowserContext, over: Partial<PretendHevy> = {}): Promise<PretendHevy> {
  const hevy: PretendHevy = { connected: true, workouts: history(), events: [], failOnce: new Set(), requests: [], ...over };
  await context.route('**/api/auth/session', (r) =>
    hevy.connected
      ? r.fulfill({ json: { access_token: 'pretend', expires_at: Date.now() + 3_600_000, username: 'jane_lifts', user_id: 'u1' } })
      : r.fulfill({ status: 401, json: { error: 'not_connected' } }),
  );
  await context.route('**/api/auth/logout', (r) => r.fulfill({ json: { ok: true } }));
  await context.route('https://api.hevyapp.com/**', (r) => {
    const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
    if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers });
    const url = new URL(r.request().url());
    hevy.requests.push(`${r.request().method()} ${url.pathname}`);
    const page = Number(url.searchParams.get('page') ?? 1);
    const json = (body: unknown, status = 200) => r.fulfill({ status, headers, json: body });
    if (url.pathname === '/v1/workouts/count') return json({ workout_count: hevy.workouts.length });
    if (url.pathname === '/v1/workouts/events') return json({ page: 1, page_count: 1, events: hevy.events.map((w) => ({ type: 'updated', workout: w })) });
    if (url.pathname === '/v1/workouts') {
      if (hevy.failOnce.delete(page)) return json({}, 503);
      return json({ page, page_count: Math.ceil(hevy.workouts.length / 10), workouts: hevy.workouts.slice((page - 1) * 10, page * 10) });
    }
    if (url.pathname === '/v1/exercise_templates') return json({ page: 1, page_count: 1, exercise_templates: TEMPLATES });
    return json({ error: 'not found' }, 404);
  });
  return hevy;
}

/** What the browser does after Hevy's consent screen: the callback sends it to #/sync. */
export async function connect(page: Page): Promise<void> {
  await page.goto('/#/sync');
  await page.getByText(/^Imported \d+ workouts from Hevy/).waitFor();
}

export async function split(page: Page, before = 'Iron House', after = 'Basic-Fit'): Promise<void> {
  await page.getByRole('group', { name: 'Where you train now' }).getByLabel('Gym name').fill(after);
  await page.getByRole('group', { name: 'The gym before' }).getByLabel('Gym name').fill(before);
  await page.getByRole('button', { name: 'Split my history' }).click();
  await page.getByRole('region', { name: 'Last workout' }).waitFor();
}

/** Opens the app again, as a new visit would. */
export async function reopen(page: Page, path = '/#/records'): Promise<void> {
  await page.goto('about:blank');
  await page.goto(path);
}
