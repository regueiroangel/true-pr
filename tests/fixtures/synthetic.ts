/** Synthetic, anonymised Hevy-shaped data. No real account data. */
import type { HevySet, HevyWorkout } from '../../src/lib/types';

export const TBAR = 'TBAR0001';
export const CURL = 'CURL0001';
export const BENCH = 'BENCH001';

let n = 0;
export function set(weight_kg: number | null, reps: number | null, type = 'normal'): HevySet {
  return { index: n++, type, weight_kg, reps, distance_meters: null, duration_seconds: null, rpe: null, custom_metric: null };
}

export function workout(id: string, start: string, exercises: Array<[string, string, HevySet[]]>): HevyWorkout {
  n = 0;
  return {
    id,
    title: `Workout ${id}`,
    description: null,
    routine_id: null,
    start_time: start,
    end_time: start,
    updated_at: start,
    created_at: start,
    exercises: exercises.map(([tid, title, sets], i) => ({ index: i, title, exercise_template_id: tid, superset_id: null, sets: sets.map((s, j) => ({ ...s, index: j })) })),
  };
}

/** Gym A until 2026-09-07, gym B from 2026-09-08 (the machine change case). */
export const gymChangeWorkouts: HevyWorkout[] = [
  workout('w1', '2026-07-01T10:00:00Z', [[TBAR, 'T Bar Row', [set(20, 12, 'warmup'), set(27.5, 10), set(27.5, 9)]]]),
  workout('w2', '2026-08-05T10:00:00Z', [[TBAR, 'T Bar Row', [set(28, 8), set(27.5, 10)]], [CURL, 'Bicep Curl (Cable)', [set(30, 10)]]]),
  workout('w3', '2026-09-08T10:00:00Z', [[TBAR, 'T Bar Row', [set(10, 12), set(10, 12)]], [CURL, 'Bicep Curl (Cable)', [set(15, 10)]]]),
  workout('w4', '2026-10-01T10:00:00Z', [[TBAR, 'T Bar Row', [set(15, 12), set(15, 10)]], [BENCH, 'Bench Press (Barbell)', [set(null, 10), set(0, 10), set(60, 0)]]]),
];
