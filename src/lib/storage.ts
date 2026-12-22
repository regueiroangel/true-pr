import { createStore, del, get, set, clear } from 'idb-keyval';
import { emptyConfig, type Config, type HevyExerciseTemplate, type HevyWorkout } from './types';

/**
 * Everything stays in this browser. Config (gyms, equipment, rules, overrides) in localStorage,
 * the imported workout cache in IndexedDB (it can be several MB).
 */
const CONFIG_KEY = 'truepr.config.v1';
const store = typeof indexedDB !== 'undefined' ? createStore('truepr', 'cache') : undefined;

export type DataSource = 'hevy' | 'demo' | 'devkey';

export interface CacheMeta {
  source: DataSource;
  lastSyncAt: string | null; // ISO, used as `since` for /v1/workouts/events
  username: string | null;
  workoutCount: number;
}

export function loadConfig(): Config {
  try {
    const raw = localStorage.getItem(CONFIG_KEY);
    if (!raw) return emptyConfig();
    return parseConfig(JSON.parse(raw));
  } catch {
    return emptyConfig();
  }
}

export function saveConfig(c: Config): void {
  localStorage.setItem(CONFIG_KEY, JSON.stringify(c));
}

/** Validates an imported config file; throws with a readable message. */
export function parseConfig(input: unknown): Config {
  if (!input || typeof input !== 'object') throw new Error('Not a True PR config file.');
  const o = input as Partial<Config>;
  if (o.version !== 1) throw new Error('Unsupported config version.');
  const base = emptyConfig();
  const arr = <T,>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);
  return {
    version: 1,
    gyms: arr<Config['gyms'][number]>(o.gyms).filter((g) => g && typeof g.id === 'string' && typeof g.name === 'string'),
    equipment: arr<Config['equipment'][number]>(o.equipment).filter((e) => e && typeof e.gymId === 'string' && typeof e.templateId === 'string' && typeof e.factor === 'number'),
    rules: arr<Config['rules'][number]>(o.rules).filter((r) => r && typeof r.id === 'string' && typeof r.gymId === 'string'),
    overrides: o.overrides && typeof o.overrides === 'object' ? { ...o.overrides } : {},
    unit: o.unit === 'lbs' ? 'lbs' : base.unit,
    includeWarmups: Boolean(o.includeWarmups),
  };
}

export async function loadCache(): Promise<{ workouts: HevyWorkout[]; templates: HevyExerciseTemplate[]; meta: CacheMeta | null }> {
  if (!store) return { workouts: [], templates: [], meta: null };
  const [workouts, templates, meta] = await Promise.all([
    get<HevyWorkout[]>('workouts', store),
    get<HevyExerciseTemplate[]>('templates', store),
    get<CacheMeta>('meta', store),
  ]);
  return { workouts: workouts ?? [], templates: templates ?? [], meta: meta ?? null };
}

export async function saveCache(workouts: HevyWorkout[], templates: HevyExerciseTemplate[], meta: CacheMeta): Promise<void> {
  if (!store) return;
  await Promise.all([set('workouts', workouts, store), set('templates', templates, store), set('meta', meta, store)]);
}

export async function clearCache(): Promise<void> {
  if (!store) return;
  await clear(store);
}

/**
 * Access ended in Hevy: drop what came from Hevy (workouts, exercises, per-workout choices).
 * Gyms, machines and date ranges were typed by the user and stay.
 */
export async function purgeHevyData(): Promise<void> {
  await clearCache();
  saveConfig({ ...loadConfig(), overrides: {} });
}

export async function clearAll(): Promise<void> {
  await clearCache();
  localStorage.removeItem(CONFIG_KEY);
}

export { del };
