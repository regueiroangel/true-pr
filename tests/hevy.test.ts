import { describe, expect, it, vi } from 'vitest';
import { applyEvents, createTransport, fetchAllTemplates, fetchAllWorkouts, fetchWorkoutEvents, HevyError, WORKOUTS_PAGE_SIZE, type Transport } from '../src/lib/hevy';
import { workout } from './fixtures/synthetic';
import type { HevyWorkout } from '../src/lib/types';

/** A fake Hevy API that enforces the documented pageSize limit and returns 404 past the last page. */
function fakeApi(workouts: HevyWorkout[]) {
  const calls: string[] = [];
  const t: Transport = async (path) => {
    calls.push(path);
    const u = new URL(`https://x${path}`);
    if (u.pathname === '/v1/workouts/count') return { workout_count: workouts.length };
    if (u.pathname === '/v1/workouts') {
      const page = Number(u.searchParams.get('page'));
      const size = Number(u.searchParams.get('pageSize'));
      if (size > 10) throw new HevyError(400, 'Invalid page size');
      const pageCount = Math.max(1, Math.ceil(workouts.length / size));
      if (page > pageCount) throw new HevyError(404, 'not found');
      return { page, page_count: pageCount, workouts: workouts.slice((page - 1) * size, page * size) };
    }
    throw new Error(`unexpected ${path}`);
  };
  return { t, calls };
}

const many = (n: number) => Array.from({ length: n }, (_, i) => workout(`w${i}`, new Date(Date.UTC(2026, 0, 1) + i * 86400000).toISOString(), []));

describe('fetchAllWorkouts pagination', () => {
  it('uses pageSize 10 and fetches every page (23 workouts = 3 pages)', async () => {
    const { t, calls } = fakeApi(many(23));
    const progress = vi.fn();
    const all = await fetchAllWorkouts(t, progress);
    expect(WORKOUTS_PAGE_SIZE).toBe(10);
    expect(all).toHaveLength(23);
    expect(new Set(all.map((w) => w.id)).size).toBe(23);
    expect(calls.filter((c) => c.startsWith('/v1/workouts?'))).toEqual([
      '/v1/workouts?page=1&pageSize=10',
      '/v1/workouts?page=2&pageSize=10',
      '/v1/workouts?page=3&pageSize=10',
    ]);
    expect(progress).toHaveBeenLastCalledWith({ done: 23, total: 23, label: 'Workouts page 3 of 3' });
  });
  it('exactly 10 workouts is one page', async () => {
    const { t, calls } = fakeApi(many(10));
    expect(await fetchAllWorkouts(t)).toHaveLength(10);
    expect(calls.filter((c) => c.startsWith('/v1/workouts?'))).toHaveLength(1);
  });
  it('an empty account makes no page requests', async () => {
    const { t, calls } = fakeApi([]);
    expect(await fetchAllWorkouts(t)).toEqual([]);
    expect(calls).toEqual(['/v1/workouts/count']);
  });
  it('dedupes a workout that shifts across pages while paging', async () => {
    const ws = many(11);
    let n = 0;
    const t: Transport = async (path) => {
      if (path.startsWith('/v1/workouts/count')) return { workout_count: 11 };
      n++;
      return n === 1 ? { page: 1, page_count: 2, workouts: ws.slice(0, 10) } : { page: 2, page_count: 2, workouts: ws.slice(9, 11) };
    };
    expect(await fetchAllWorkouts(t)).toHaveLength(11);
  });
});

describe('events and templates', () => {
  it('pages events and applies updates and deletes (newest first in the API)', async () => {
    const t: Transport = async (path) => {
      const page = Number(new URL(`https://x${path}`).searchParams.get('page'));
      expect(path).toContain('pageSize=10');
      expect(path).toContain('since=2026-01-01T00%3A00%3A00.000Z');
      if (page === 1) return { page: 1, page_count: 2, events: [{ type: 'deleted', id: 'w1' }, { type: 'updated', workout: { ...workout('w2', '2026-01-03T00:00:00Z', []), title: 'edited' } }] };
      return { page: 2, page_count: 2, events: [{ type: 'updated', workout: workout('w3', '2026-01-04T00:00:00Z', []) }] };
    };
    const events = await fetchWorkoutEvents(t, '2026-01-01T00:00:00.000Z');
    expect(events).toHaveLength(3);
    const next = applyEvents([workout('w1', '2026-01-01T00:00:00Z', []), workout('w2', '2026-01-02T00:00:00Z', [])], events);
    expect(next.map((w) => w.id)).toEqual(['w3', 'w2']);
    expect(next.find((w) => w.id === 'w2')!.title).toBe('edited');
  });
  it('fetches templates 100 at a time', async () => {
    const calls: string[] = [];
    const t: Transport = async (path) => {
      calls.push(path);
      const page = Number(new URL(`https://x${path}`).searchParams.get('page'));
      return { page, page_count: 2, exercise_templates: [{ id: `t${page}`, title: 'x', type: 'weight_reps' }] };
    };
    expect(await fetchAllTemplates(t)).toHaveLength(2);
    expect(calls[0]).toBe('/v1/exercise_templates?page=1&pageSize=100');
  });
});

describe('createTransport', () => {
  const ok = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });
  it('sends the bearer token and retries once with a new token on 401', async () => {
    const seen: Array<string | undefined> = [];
    const fetchImpl = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
      const auth = (init?.headers as Record<string, string>).Authorization;
      seen.push(auth);
      return auth === 'Bearer new' ? ok({ workout_count: 1 }) : new Response('', { status: 401 });
    });
    const t = createTransport({ fetchImpl: fetchImpl as typeof fetch, getToken: async () => 'old', onUnauthorized: async () => 'new' });
    expect(await t('/v1/workouts/count')).toEqual({ workout_count: 1 });
    expect(seen).toEqual(['Bearer old', 'Bearer new']);
  });
  it('retries a brief server or network failure, so one bad page does not lose an import', async () => {
    const answers = [() => new Response('', { status: 503 }), () => Promise.reject(new TypeError('Failed to fetch')), () => new Response('{"ok":1}')];
    const fetchImpl = vi.fn(async () => answers.shift()!());
    const t = createTransport({ fetchImpl: fetchImpl as typeof fetch, sleep: async () => {} });
    expect(await t('/v1/workouts')).toEqual({ ok: 1 });
  });

  it('gives up on a server failure that lasts', async () => {
    const fetchImpl = vi.fn(async () => new Response('', { status: 500 }));
    const t = createTransport({ fetchImpl: fetchImpl as typeof fetch, sleep: async () => {} });
    await expect(t('/v1/workouts')).rejects.toMatchObject({ status: 500 });
    expect(fetchImpl).toHaveBeenCalledTimes(3);
  });

  it('waits and retries on 429, then gives up with a readable error', async () => {
    const sleep = vi.fn(async () => undefined);
    const fetchImpl = vi.fn(async () => new Response('', { status: 429 }));
    const t = createTransport({ fetchImpl: fetchImpl as typeof fetch, sleep, retryDelaysMs: [1, 2] });
    await expect(t('/v1/workouts')).rejects.toMatchObject({ status: 429 });
    expect(fetchImpl).toHaveBeenCalledTimes(3);
    expect(sleep).toHaveBeenCalledTimes(2);
  });
});
