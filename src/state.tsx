import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { clearAll, clearCache, loadCache, loadConfig, purgeHevyData, saveCache, saveConfig, type CacheMeta, type DataSource } from './lib/storage';
import { flattenSets, recordsIn, summarizeExercises, type ExerciseSummary, type SetRow } from './lib/records';
import { suggestEquipmentChanges, suggestMerges, type ChangeSuggestion, type MergeSuggestion } from './lib/insights';
import { assignWorkout } from './lib/assign';
import { syncFromHevy, transportFor } from './lib/sync';
import { getAccessToken, logout, sessionUsername } from './lib/auth';
import { purgeIfRevoked } from './lib/connection';
import { HevyError, type Progress } from './lib/hevy';
import { demoWorkouts, DEMO_TEMPLATES } from './lib/demo';
import { NO_GYM_KEY } from './lib/records';
import { NO_GYM_COLOR } from './lib/ids';
import { emptyConfig } from './lib/types';
import type { Config, Gym, HevyExerciseTemplate, HevyWorkout } from './lib/types';

export type SyncStatus = { kind: 'idle' } | { kind: 'syncing'; progress: Progress | null } | { kind: 'error'; message: string; needsConnect: boolean };

interface AppState {
  ready: boolean;
  config: Config;
  setConfig: (fn: (c: Config) => Config) => void;
  workouts: HevyWorkout[];
  templates: Record<string, HevyExerciseTemplate>;
  meta: CacheMeta | null;
  rows: SetRow[];
  summaries: ExerciseSummary[];
  suggestions: ChangeSuggestion[];
  duplicates: MergeSuggestion[];
  sync: SyncStatus;
  notice: string | null;
  setNotice: (s: string | null) => void;
  runSync: (source: DataSource, opts?: { full?: boolean; quiet?: boolean }) => Promise<void>;
  loadDemo: () => Promise<void>;
  disconnect: () => Promise<void>;
  gym: (key: string) => Gym | { id: string; name: string; color: string; notes?: string };
}

const Ctx = createContext<AppState | null>(null);

export function useApp(): AppState {
  const v = useContext(Ctx);
  if (!v) throw new Error('useApp outside provider');
  return v;
}

/** Shortest time between two background checks. */
const CHECK_EVERY_MS = 2 * 60_000;

/** "1 new workout: Push at Iron House, 2 records there." */
function arrived(added: HevyWorkout[], all: HevyWorkout[], config: Config): string {
  if (added.length > 1) {
    const missing = added.filter((w) => assignWorkout(w, config).gymId == null).length;
    return `${added.length} new workouts from Hevy.${missing > 0 && config.gyms.length > 0 ? ` ${missing} have no gym yet.` : ''}`;
  }
  const [w] = added;
  const gym = config.gyms.find((g) => g.id === assignWorkout(w, config).gymId);
  const n = recordsIn(flattenSets(all, config), w.id).records.length;
  return `New from Hevy: ${w.title}${gym ? ` at ${gym.name}` : ''}.${n > 0 ? ` ${n} ${n === 1 ? 'record' : 'records'}${gym ? ' there' : ''}.` : ''}`;
}

const NO_GYM: Gym = { id: NO_GYM_KEY, name: 'No gym set', color: NO_GYM_COLOR };

export function AppProvider({ children }: { children: ReactNode }) {
  const [config, setConfigState] = useState<Config>(() => loadConfig());
  const [workouts, setWorkouts] = useState<HevyWorkout[]>([]);
  const [templateList, setTemplateList] = useState<HevyExerciseTemplate[]>([]);
  const [meta, setMeta] = useState<CacheMeta | null>(null);
  const [ready, setReady] = useState(false);
  const [sync, setSync] = useState<SyncStatus>({ kind: 'idle' });
  const [notice, setNotice] = useState<string | null>(null);
  const syncing = useRef(false);
  const lastTry = useRef(0);

  const dropIfRevoked = useCallback(async (source: DataSource | undefined) => {
    if (!(await purgeIfRevoked(source, () => getAccessToken(), purgeHevyData))) return false;
    setWorkouts([]);
    setTemplateList([]);
    setMeta(null);
    setConfigState(loadConfig());
    setSync({ kind: 'idle' });
    setNotice('Your Hevy connection ended, so True PR deleted the imported workouts from this browser. Your gyms are still here.');
    return true;
  }, []);

  useEffect(() => {
    loadCache()
      .then((c) => {
        setWorkouts(c.workouts);
        setTemplateList(c.templates);
        setMeta(c.meta);
      })
      .finally(() => setReady(true));
  }, []);

  const setConfig = useCallback((fn: (c: Config) => Config) => {
    setConfigState((prev) => {
      const next = fn(prev);
      saveConfig(next);
      return next;
    });
  }, []);

  const templates = useMemo(() => Object.fromEntries(templateList.map((t) => [t.id, t])), [templateList]);
  const rows = useMemo(() => flattenSets(workouts, config), [workouts, config]);
  const summaries = useMemo(() => summarizeExercises(rows, config, templates), [rows, config, templates]);
  const suggestions = useMemo(() => suggestEquipmentChanges(rows), [rows]);
  const duplicates = useMemo(() => suggestMerges(summaries, templates, config), [summaries, templates, config]);

  const runSync = useCallback(
    async (source: DataSource, opts: { full?: boolean; quiet?: boolean } = {}) => {
      if (syncing.current) return;
      syncing.current = true;
      lastTry.current = Date.now();
      if (!opts.quiet) setSync({ kind: 'syncing', progress: null });
      try {
        // Signed in as someone else: never mix two accounts.
        const token = source === 'hevy' ? await getAccessToken() : null;
        if (source === 'hevy' && token === null) throw new HevyError(401, 'Your Hevy session ended. Connect again.');
        const other = source === 'hevy' && meta?.username != null && sessionUsername() != null && sessionUsername() !== meta.username;
        const prev = opts.full || other || meta?.source !== source ? { workouts: [], templates: [], meta: null } : { workouts, templates: templateList, meta };
        const res = await syncFromHevy(transportFor(source), source, prev, (p) => !opts.quiet && setSync({ kind: 'syncing', progress: p }));
        const username = sessionUsername() ?? res.meta.username;
        const m = { ...res.meta, username };
        await saveCache(res.workouts, res.templates, m);
        // The sample gyms do not follow the user into their own account.
        if (meta?.source === 'demo' && meta.sampleSetup) setConfig((c) => ({ ...emptyConfig(), unit: c.unit, includeWarmups: c.includeWarmups }));
        setWorkouts(res.workouts);
        setTemplateList(res.templates);
        setMeta(m);
        setSync({ kind: 'idle' });
        const known = new Set(prev.workouts.map((w) => w.id));
        const added = res.workouts.filter((w) => !known.has(w.id));
        if (res.mode === 'incremental' && added.length > 0) setNotice(arrived(added, res.workouts, config));
        else if (!opts.quiet)
          setNotice(
            res.mode === 'full'
              ? `Imported ${res.workouts.length} workouts from Hevy.${res.templatesError ? ` (${res.templatesError})` : ''}`
              : `Up to date: ${res.workouts.length} workouts.`,
          );
      } catch (e) {
        const status = e instanceof HevyError ? e.status : 0;
        const message = e instanceof Error ? e.message : 'Sync failed.';
        if (status === 401 && (await dropIfRevoked(source))) return;
        // A background check that fails changes nothing on screen: the next one tries again.
        if (opts.quiet) return;
        setSync({ kind: 'error', message: status === 0 && /fetch/i.test(message) ? 'Could not reach Hevy. Check your connection and try again.' : message, needsConnect: status === 401 || /Connect again/.test(message) });
      } finally {
        syncing.current = false;
      }
    },
    [meta, workouts, templateList, config, setConfig, dropIfRevoked],
  );

  // New workouts arrive by themselves: on opening True PR and on coming back to it.
  const latestSync = useRef(runSync);
  latestSync.current = runSync;
  const source = meta?.source;
  useEffect(() => {
    if (!ready || !source || source === 'demo') return;
    const check = () => {
      if (document.visibilityState !== 'visible' || window.location.hash.startsWith('#/sync')) return;
      if (Date.now() - lastTry.current < CHECK_EVERY_MS) return;
      void latestSync.current(source, { quiet: true });
    };
    check();
    document.addEventListener('visibilitychange', check);
    return () => document.removeEventListener('visibilitychange', check);
  }, [ready, source]);

  const loadDemo = useCallback(async () => {
    const ws = demoWorkouts();
    const m: CacheMeta = { source: 'demo', lastSyncAt: null, username: null, workoutCount: ws.length, sampleSetup: config.gyms.length === 0 };
    await saveCache(ws, DEMO_TEMPLATES, m);
    setWorkouts(ws);
    setTemplateList(DEMO_TEMPLATES);
    setMeta(m);
    setNotice(`Loaded ${ws.length} sample workouts. Nothing here comes from a real account.`);
  }, [config.gyms.length]);

  const disconnect = useCallback(async () => {
    await logout();
    await clearAll();
    setWorkouts([]);
    setTemplateList([]);
    setMeta(null);
    setConfigState(loadConfig());
    setSync({ kind: 'idle' });
    setNotice('Disconnected. All True PR data was deleted from this browser.');
  }, []);

  const gym = useCallback((key: string) => config.gyms.find((g) => g.id === key) ?? NO_GYM, [config.gyms]);

  const value: AppState = { ready, config, setConfig, workouts, templates, meta, rows, summaries, suggestions, duplicates, sync, notice, setNotice, runSync, loadDemo, disconnect, gym };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export { clearCache };
