import type { HevyExerciseTemplate, HevySet, HevyWorkout } from './types';

/**
 * Synthetic sample account (no real data): one lifter, two gyms, equipment changes on 8 Sep 2026.
 * Machine lifts drop because the new machines load differently; the barbell bench press does not.
 * One workout in November is a visit to the old gym, tagged in Hevy with #oldgym.
 */
export const DEMO_TEMPLATES: HevyExerciseTemplate[] = [
  { id: 'DEMO-TBAR', title: 'T Bar Row', type: 'weight_reps', equipment: 'machine', primary_muscle_group: 'upper_back' },
  { id: 'DEMO-CURL', title: 'Bicep Curl (Cable)', type: 'weight_reps', equipment: 'machine', primary_muscle_group: 'biceps' },
  { id: 'DEMO-PULL', title: 'Lat Pulldown (Cable)', type: 'weight_reps', equipment: 'machine', primary_muscle_group: 'lats' },
  { id: 'DEMO-LEGP', title: 'Leg Press (Machine)', type: 'weight_reps', equipment: 'machine', primary_muscle_group: 'quadriceps' },
  { id: 'DEMO-BNCH', title: 'Bench Press (Barbell)', type: 'weight_reps', equipment: 'barbell', primary_muscle_group: 'chest' },
];

export const DEMO_CHANGE_DATE = '2026-09-08';

const VISIT = Date.UTC(2026, 10, 2);
/** On the visit, the old machines feel as they did in June. */
const VISIT_LEVEL = Date.UTC(2026, 5, 15);

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

const round = (x: number, step: number) => Math.round(x / step) * step;

interface Plan {
  id: string;
  title: string;
  /** Working weight at the old gym at the start, and at the new gym on day one. */
  oldStart: number;
  newStart: number;
  step: number;
  weeklyGain: number; // fraction per week
  reps: [number, number];
}

const PLANS: Plan[] = [
  { id: 'DEMO-TBAR', title: 'T Bar Row', oldStart: 25, newStart: 10, step: 2.5, weeklyGain: 0.012, reps: [8, 12] },
  { id: 'DEMO-CURL', title: 'Bicep Curl (Cable)', oldStart: 25, newStart: 12.5, step: 1.25, weeklyGain: 0.01, reps: [10, 12] },
  { id: 'DEMO-PULL', title: 'Lat Pulldown (Cable)', oldStart: 55, newStart: 40, step: 2.5, weeklyGain: 0.008, reps: [8, 12] },
  { id: 'DEMO-LEGP', title: 'Leg Press (Machine)', oldStart: 160, newStart: 100, step: 5, weeklyGain: 0.01, reps: [10, 12] },
  { id: 'DEMO-BNCH', title: 'Bench Press (Barbell)', oldStart: 70, newStart: 75, step: 2.5, weeklyGain: 0.006, reps: [5, 8] },
];

export function demoWorkouts(): HevyWorkout[] {
  const rand = rng(42);
  const out: HevyWorkout[] = [];
  const start = Date.UTC(2026, 2, 2); // 2 Mar 2026
  const end = Date.UTC(2026, 11, 16);
  const change = Date.parse(`${DEMO_CHANGE_DATE}T00:00:00Z`);
  let i = 0;
  for (let t = start; t <= end; t += 86_400_000) {
    const dow = new Date(t).getUTCDay();
    if (dow !== 1 && dow !== 4) continue; // Monday and Thursday
    if (rand() < 0.12) continue; // some missed sessions
    if (t > Date.UTC(2026, 7, 10) && t < change) continue; // summer break before the move
    const visit = t === VISIT;
    const newGym = t >= change && !visit;
    const weeks = ((visit ? VISIT_LEVEL : t) - (newGym ? change : start)) / (7 * 86_400_000);
    const exercises = PLANS.map((p, idx) => {
      const base = newGym ? p.newStart : p.oldStart;
      const w = round(base * (1 + p.weeklyGain * weeks), p.step);
      const sets: HevySet[] = [];
      sets.push({ index: 0, type: 'warmup', weight_kg: round(w * 0.5, p.step), reps: 10, rpe: null });
      for (let s = 1; s <= 3; s++) {
        const reps = Math.max(p.reps[0] - 1, Math.round(p.reps[1] - (s - 1) * 1.3 - rand() * 2));
        sets.push({ index: s, type: s === 3 && rand() < 0.3 ? 'failure' : 'normal', weight_kg: w, reps, rpe: 7 + s });
      }
      return { index: idx, title: p.title, exercise_template_id: p.id, superset_id: null, sets };
    });
    const iso = new Date(t + (17 + Math.floor(rand() * 3)) * 3_600_000).toISOString().replace('.000Z', 'Z');
    out.push({
      id: `demo-${String(++i).padStart(3, '0')}`,
      title: dow === 1 ? 'Upper A' : 'Upper B',
      description: visit ? 'Home for the long weekend #oldgym' : null,
      routine_id: dow === 1 ? 'demo-upper-a' : 'demo-upper-b',
      start_time: iso,
      end_time: iso,
      exercises,
    });
  }
  return out.sort((a, b) => b.start_time.localeCompare(a.start_time));
}
