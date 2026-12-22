import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { purgeIfRevoked } from '../src/lib/connection';
import { loadCache, loadConfig, purgeHevyData, saveCache, saveConfig } from '../src/lib/storage';
import { emptyConfig } from '../src/lib/types';
import { gymChangeWorkouts } from './fixtures/synthetic';

const items = new Map<string, string>();
vi.stubGlobal('localStorage', {
  getItem: (k: string) => items.get(k) ?? null,
  setItem: (k: string, v: string) => void items.set(k, v),
  removeItem: (k: string) => void items.delete(k),
});

const meta = { source: 'hevy' as const, lastSyncAt: null, username: 'lifter', workoutCount: 4 };

describe('revoked access', () => {
  it('deletes Hevy data when the session is gone', async () => {
    const purge = vi.fn(async () => {});
    expect(await purgeIfRevoked('hevy', async () => null, purge)).toBe(true);
    expect(purge).toHaveBeenCalledOnce();
  });

  it('keeps data while the session still works', async () => {
    const purge = vi.fn(async () => {});
    expect(await purgeIfRevoked('hevy', async () => 'token', purge)).toBe(false);
    expect(purge).not.toHaveBeenCalled();
  });

  it('keeps data when the sign-in service cannot be reached', async () => {
    const purge = vi.fn(async () => {});
    const offline = async () => Promise.reject(new Error('Failed to fetch'));
    expect(await purgeIfRevoked('hevy', offline, purge)).toBe(false);
    expect(purge).not.toHaveBeenCalled();
  });

  it('never touches sample data or an empty app', async () => {
    const getToken = vi.fn(async () => null);
    const purge = vi.fn(async () => {});
    expect(await purgeIfRevoked('demo', getToken, purge)).toBe(false);
    expect(await purgeIfRevoked(undefined, getToken, purge)).toBe(false);
    expect(getToken).not.toHaveBeenCalled();
    expect(purge).not.toHaveBeenCalled();
  });
});

describe('purgeHevyData', () => {
  beforeEach(() => items.clear());

  it('removes imported workouts and per-workout choices, keeps the gyms the user typed', async () => {
    await saveCache(gymChangeWorkouts, [], meta);
    saveConfig({ ...emptyConfig(), gyms: [{ id: 'g1', name: 'Old gym', color: '#000' }], overrides: { w1: 'g1' }, routines: [{ routineId: 'r1', gymId: 'g1', from: null }], merges: { a: 'b' } });
    await purgeHevyData();
    expect(await loadCache()).toEqual({ workouts: [], templates: [], meta: null });
    expect(loadConfig()).toMatchObject({ overrides: {}, routines: [], merges: {} });
    expect(loadConfig().gyms.map((g) => g.name)).toEqual(['Old gym']);
  });
});
