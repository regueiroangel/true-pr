import type { HevyExerciseTemplate, HevyWorkout, TemplatesPage, WorkoutEventsPage, WorkoutsPage } from './types';

export const HEVY_API = 'https://api.hevyapp.com';
/** The API rejects pageSize > 10 on /v1/workouts and /v1/workouts/events with HTTP 400. */
export const WORKOUTS_PAGE_SIZE = 10;
/** /v1/exercise_templates allows up to 100. */
export const TEMPLATES_PAGE_SIZE = 100;

export class HevyError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

/** A transport performs one GET against the Hevy API and returns parsed JSON. */
export type Transport = (path: string) => Promise<unknown>;

export interface TransportOptions {
  baseUrl?: string;
  /** Returns a bearer token, or null to send no Authorization header (dev proxy adds the api-key). */
  getToken?: () => Promise<string | null>;
  /** Called once on 401 to get a new token; return null to give up. */
  onUnauthorized?: () => Promise<string | null>;
  fetchImpl?: typeof fetch;
  /** Waits used after HTTP 429 (Hevy sends no Retry-After; limits are fixed windows). */
  retryDelaysMs?: number[];
  sleep?: (ms: number) => Promise<void>;
}

/** Waits after a server or network failure: one bad page must not lose a long import. */
const FAILURE_DELAYS_MS = [1_000, 4_000];

const defaultSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export function createTransport(opts: TransportOptions = {}): Transport {
  const base = opts.baseUrl ?? HEVY_API;
  const doFetch = opts.fetchImpl ?? ((...a: Parameters<typeof fetch>) => fetch(...a));
  const delays = opts.retryDelaysMs ?? [5_000, 20_000, 60_000];
  const sleep = opts.sleep ?? defaultSleep;
  return async (path: string) => {
    let token = opts.getToken ? await opts.getToken() : null;
    let retried401 = false;
    let limited = 0;
    let failed = 0;
    for (;;) {
      const headers: Record<string, string> = { Accept: 'application/json' };
      if (token) headers.Authorization = `Bearer ${token}`;
      let res: Response;
      try {
        res = await doFetch(`${base}${path}`, { headers });
      } catch (e) {
        if (failed >= FAILURE_DELAYS_MS.length) throw e;
        await sleep(FAILURE_DELAYS_MS[failed++]);
        continue;
      }
      if (res.ok) return res.json();
      if (res.status === 401 && !retried401 && opts.onUnauthorized) {
        retried401 = true;
        token = await opts.onUnauthorized();
        if (token) continue;
      }
      if (res.status === 429 && limited < delays.length) {
        await sleep(delays[limited++]);
        continue;
      }
      if (res.status >= 500 && failed < FAILURE_DELAYS_MS.length) {
        await sleep(FAILURE_DELAYS_MS[failed++]);
        continue;
      }
      throw new HevyError(res.status, describeStatus(res.status, path));
    }
  };
}

export function describeStatus(status: number, path: string): string {
  if (status === 401) return 'Your Hevy session expired. Connect again.';
  if (status === 403) return `Hevy refused ${path.split('?')[0]} (missing permission).`;
  if (status === 429) return 'Hevy rate limit reached. Wait a few minutes and sync again.';
  if (status === 400) return `Hevy rejected the request ${path.split('?')[0]} (HTTP 400).`;
  return `Hevy API error ${status} on ${path.split('?')[0]}.`;
}

export interface Progress {
  done: number;
  total: number | null;
  label: string;
}

/** A page past the end may come back as 404: treat it as "no more pages". */
async function getPage<T>(t: Transport, path: string): Promise<T | null> {
  try {
    return (await t(path)) as T;
  } catch (e) {
    if (e instanceof HevyError && e.status === 404) return null;
    throw e;
  }
}

export async function getWorkoutCount(t: Transport): Promise<number> {
  const r = (await t('/v1/workouts/count')) as { workout_count?: number };
  return r.workout_count ?? 0;
}

/** Full import: page through /v1/workouts with pageSize 10 until page_count. */
export async function fetchAllWorkouts(t: Transport, onProgress?: (p: Progress) => void): Promise<HevyWorkout[]> {
  let total: number | null = null;
  try {
    total = await getWorkoutCount(t);
  } catch {
    total = null; // count is only for the progress bar
  }
  const all: HevyWorkout[] = [];
  if (total === 0) return all;
  const seen = new Set<string>();
  let page = 1;
  let pageCount = 1;
  do {
    const r = await getPage<WorkoutsPage>(t, `/v1/workouts?page=${page}&pageSize=${WORKOUTS_PAGE_SIZE}`);
    if (!r) break;
    pageCount = r.page_count ?? 1;
    const ws = r.workouts ?? [];
    for (const w of ws) {
      if (!seen.has(w.id)) {
        seen.add(w.id);
        all.push(w);
      }
    }
    onProgress?.({ done: all.length, total, label: `Workouts page ${page} of ${pageCount}` });
    if (ws.length === 0) break;
    page++;
  } while (page <= pageCount);
  return all;
}

/** Incremental sync: apply /v1/workouts/events since a timestamp to a local cache. */
export async function fetchWorkoutEvents(t: Transport, sinceIso: string, onProgress?: (p: Progress) => void): Promise<WorkoutEventsPage['events']> {
  const events: WorkoutEventsPage['events'] = [];
  let page = 1;
  let pageCount = 1;
  do {
    const r = await getPage<WorkoutEventsPage>(t, `/v1/workouts/events?page=${page}&pageSize=${WORKOUTS_PAGE_SIZE}&since=${encodeURIComponent(sinceIso)}`);
    if (!r) break;
    pageCount = r.page_count ?? 1;
    events.push(...(r.events ?? []));
    onProgress?.({ done: events.length, total: null, label: `Changes page ${page} of ${pageCount}` });
    if ((r.events ?? []).length === 0) break;
    page++;
  } while (page <= pageCount);
  return events;
}

export function applyEvents(cache: HevyWorkout[], events: WorkoutEventsPage['events']): HevyWorkout[] {
  const map = new Map(cache.map((w) => [w.id, w]));
  // Events are newest first: apply oldest first so the newest state wins.
  for (const ev of [...events].reverse()) {
    if (ev.type === 'deleted') map.delete(ev.id);
    else if (ev.type === 'updated' && ev.workout) map.set(ev.workout.id, ev.workout);
  }
  return [...map.values()].sort((a, b) => b.start_time.localeCompare(a.start_time));
}

export async function fetchAllTemplates(t: Transport, onProgress?: (p: Progress) => void): Promise<HevyExerciseTemplate[]> {
  const all: HevyExerciseTemplate[] = [];
  let page = 1;
  let pageCount = 1;
  do {
    const r = await getPage<TemplatesPage>(t, `/v1/exercise_templates?page=${page}&pageSize=${TEMPLATES_PAGE_SIZE}`);
    if (!r) break;
    pageCount = r.page_count ?? 1;
    all.push(...(r.exercise_templates ?? []));
    onProgress?.({ done: all.length, total: null, label: `Exercises page ${page} of ${pageCount}` });
    if ((r.exercise_templates ?? []).length === 0) break;
    page++;
  } while (page <= pageCount);
  return all;
}
