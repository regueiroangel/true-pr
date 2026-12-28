import { createStore, get, set, clear } from 'idb-keyval';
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
  /** Hevy account the cache belongs to. */
  userId?: string | null;
  workoutCount: number;
  /** Sample data only: there was no setup before it, so what is there now belongs to the sample. */
  sampleSetup?: boolean;
}

/** First guess for the unit: pounds in the United States. Hevy always sends kilograms; Settings can change it. */
function localUnit(): Config['unit'] {
  return typeof navigator !== 'undefined' && /-US$/.test(navigator.language) ? 'lbs' : 'kg';
}

export function loadConfig(): Config {
  try {
    const raw = localStorage.getItem(CONFIG_KEY);
    if (!raw) return { ...emptyConfig(), unit: localUnit() };
    return parseConfig(JSON.parse(raw));
  } catch {
    return emptyConfig();
  }
}

export function saveConfig(c: Config): void {
  localStorage.setItem(CONFIG_KEY, JSON.stringify(c));
}

/** Calls back when another tab changes the setup, so two open tabs never overwrite each other. */
export function onConfigChange(fn: (c: Config) => void): () => void {
  const listen = (e: StorageEvent) => {
    if (e.key === CONFIG_KEY || e.key === null) fn(loadConfig());
  };
  window.addEventListener('storage', listen);
  return () => window.removeEventListener('storage', listen);
}

function strings(v: unknown): Record<string, string> {
  if (!v || typeof v !== 'object') return {};
  return Object.fromEntries(Object.entries(v).filter((e): e is [string, string] => typeof e[1] === 'string'));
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
    gyms: arr<Config['gyms'][number]>(o.gyms).filter((g) => g && typeof g.id === 'string' && typeof g.name === 'string').map((g) => ({ ...g, tags: arr<string>(g.tags).filter((t) => typeof t === 'string') })),
    equipment: arr<Config['equipment'][number]>(o.equipment).filter((e) => e && typeof e.gymId === 'string' && typeof e.templateId === 'string' && typeof e.factor === 'number' && Number.isFinite(e.factor) && e.factor > 0),
    rules: arr<Config['rules'][number]>(o.rules).filter((r) => r && typeof r.id === 'string' && typeof r.gymId === 'string'),
    // Absent in setup files made before 22 Dec 2026.
    routines: arr<Config['routines'][number]>(o.routines).filter((r) => r && typeof r.routineId === 'string' && typeof r.gymId === 'string').map((r) => ({ ...r, from: typeof r.from === 'string' ? r.from : null })),
    merges: strings(o.merges),
    overrides: strings(o.overrides),
    ignored: arr<string>(o.ignored).filter((d) => typeof d === 'string'),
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
 * Access ended in Hevy: drop what came from Hevy (workouts, exercises) and the choices tied to it
 * (per workout, per routine, joined exercises).
 * Gyms, machines and date ranges were typed by the user and stay; factors estimated from the workouts go.
 */
export async function purgeHevyData(): Promise<void> {
  await clearCache();
  const c = loadConfig();
  saveConfig({ ...c, equipment: c.equipment.filter((e) => !e.estimated), overrides: {}, routines: [], merges: {}, ignored: [] });
}

export async function clearAll(): Promise<void> {
  await clearCache();
  localStorage.removeItem(CONFIG_KEY);
}

