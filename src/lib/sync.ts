import { applyEvents, createTransport, fetchAllTemplates, fetchAllWorkouts, fetchWorkoutEvents, HevyError, type Progress, type Transport } from './hevy';
import { getAccessToken } from './auth';
import type { CacheMeta, DataSource } from './storage';
import type { HevyExerciseTemplate, HevyWorkout } from './types';

export function transportFor(source: DataSource): Transport {
  if (source === 'devkey') {
    // Local development only: the Vite dev server adds the api-key header (see vite.config.ts).
    return createTransport({ baseUrl: '/dev-hevy', getToken: async () => null });
  }
  return createTransport({ getToken: () => getAccessToken(), onUnauthorized: () => getAccessToken(true) });
}

export interface SyncResult {
  workouts: HevyWorkout[];
  templates: HevyExerciseTemplate[];
  meta: CacheMeta;
  mode: 'full' | 'incremental';
  templatesError?: string;
}

export async function syncFromHevy(
  t: Transport,
  source: DataSource,
  prev: { workouts: HevyWorkout[]; templates: HevyExerciseTemplate[]; meta: CacheMeta | null },
  onProgress?: (p: Progress) => void,
  now: () => Date = () => new Date(),
): Promise<SyncResult> {
  // Small margin so events saved while we were syncing are not missed (applying them twice is harmless).
  const startedAt = new Date(now().getTime() - 10 * 60_000).toISOString();
  let workouts: HevyWorkout[];
  let mode: SyncResult['mode'];
  if (prev.meta?.lastSyncAt && prev.meta.source === source && prev.workouts.length > 0) {
    const events = await fetchWorkoutEvents(t, prev.meta.lastSyncAt, onProgress);
    workouts = applyEvents(prev.workouts, events);
    mode = 'incremental';
  } else {
    workouts = (await fetchAllWorkouts(t, onProgress)).sort((a, b) => b.start_time.localeCompare(a.start_time));
    mode = 'full';
  }
  let templates = prev.templates;
  let templatesError: string | undefined;
  if (mode === 'full' || templates.length === 0 || hasUnknownTemplates(workouts, templates)) {
    try {
      templates = await fetchAllTemplates(t, onProgress);
    } catch (e) {
      // Exercise names come from workouts anyway; templates only add equipment category.
      templatesError = e instanceof HevyError ? e.message : 'Could not load exercise details.';
    }
  }
  return {
    workouts,
    templates,
    mode,
    templatesError,
    meta: { source, lastSyncAt: startedAt, username: prev.meta?.username ?? null, workoutCount: workouts.length },
  };
}

function hasUnknownTemplates(workouts: HevyWorkout[], templates: HevyExerciseTemplate[]): boolean {
  const known = new Set(templates.map((t) => t.id));
  return workouts.some((w) => w.exercises.some((e) => !known.has(e.exercise_template_id)));
}
