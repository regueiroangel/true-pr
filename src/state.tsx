import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { clearAll, clearCache, loadCache, loadConfig, purgeHevyData, saveCache, saveConfig, type CacheMeta, type DataSource } from './lib/storage';
import { flattenSets, summarizeExercises, type ExerciseSummary, type SetRow } from './lib/records';
import { suggestEquipmentChanges, type ChangeSuggestion } from './lib/insights';
import { syncFromHevy, transportFor } from './lib/sync';
import { getAccessToken, logout, sessionUsername } from './lib/auth';
import { purgeIfRevoked } from './lib/connection';
import { HevyError, type Progress } from './lib/hevy';
import { demoWorkouts, DEMO_TEMPLATES } from './lib/demo';
import { NO_GYM_KEY } from './lib/records';
import { NO_GYM_COLOR } from './lib/ids';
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
  sync: SyncStatus;
  notice: string | null;
  setNotice: (s: string | null) => void;
  runSync: (source: DataSource, opts?: { full?: boolean }) => Promise<void>;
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
        // Not awaited: cached records show at once, and disappear if access was revoked.
        void dropIfRevoked(c.meta?.source);
      })
      .finally(() => setReady(true));
  }, [dropIfRevoked]);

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

  const runSync = useCallback(
    async (source: DataSource, opts: { full?: boolean } = {}) => {
      if (syncing.current) return;
      syncing.current = true;
      setSync({ kind: 'syncing', progress: null });
      try {
        const prev = opts.full || meta?.source !== source ? { workouts: [], templates: [], meta: null } : { workouts, templates: templateList, meta };
        const res = await syncFromHevy(transportFor(source), source, prev, (p) => setSync({ kind: 'syncing', progress: p }));
        const username = sessionUsername() ?? res.meta.username;
        const m = { ...res.meta, username };
        await saveCache(res.workouts, res.templates, m);
        setWorkouts(res.workouts);
        setTemplateList(res.templates);
        setMeta(m);
        setSync({ kind: 'idle' });
        setNotice(
          res.mode === 'full'
            ? `Imported ${res.workouts.length} workouts from Hevy.${res.templatesError ? ` (${res.templatesError})` : ''}`
            : `Up to date: ${res.workouts.length} workouts.`,
        );
      } catch (e) {
        const status = e instanceof HevyError ? e.status : 0;
        const message = e instanceof Error ? e.message : 'Sync failed.';
        if (status === 401 && (await dropIfRevoked(source))) return;
        setSync({ kind: 'error', message: status === 0 && /fetch/i.test(message) ? 'Could not reach Hevy. Check your connection and try again.' : message, needsConnect: status === 401 || /Connect again/.test(message) });
      } finally {
        syncing.current = false;
      }
    },
    [meta, workouts, templateList, dropIfRevoked],
  );

  const loadDemo = useCallback(async () => {
    const ws = demoWorkouts();
    const m: CacheMeta = { source: 'demo', lastSyncAt: null, username: null, workoutCount: ws.length };
    await saveCache(ws, DEMO_TEMPLATES, m);
    setWorkouts(ws);
    setTemplateList(DEMO_TEMPLATES);
    setMeta(m);
    setNotice(`Loaded ${ws.length} sample workouts. Nothing here comes from a real account.`);
  }, []);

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

  const value: AppState = { ready, config, setConfig, workouts, templates, meta, rows, summaries, suggestions, sync, notice, setNotice, runSync, loadDemo, disconnect, gym };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export { clearCache };
