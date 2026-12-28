import { describe, expect, it } from 'vitest';
import { flattenSets, recordsIn, sessionSeries, summarizeExercises } from '../src/lib/records';
import { goalFor } from '../src/lib/targets';
import { suggestEquipmentChanges } from '../src/lib/insights';
import { splitAt } from '../src/lib/setup';
import { fitMachines } from '../src/lib/machine';
import { applyScale } from '../src/lib/scale';
import { parseConfig } from '../src/lib/storage';
import { assignWorkout } from '../src/lib/assign';
import { emptyConfig, type HevyExerciseTemplate, type HevyWorkout } from '../src/lib/types';

/** Made-up histories, the same ones on every run. What must hold for all of them, not only for the examples in the other tests. */
function random(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const TEMPLATES: Record<string, HevyExerciseTemplate> = {
  M1: { id: 'M1', title: 'Row', type: 'weight_reps', equipment: 'machine' },
  M2: { id: 'M2', title: 'Press', type: 'weight_reps', equipment: 'machine' },
  B: { id: 'B', title: 'Bench Press (Barbell)', type: 'weight_reps', equipment: 'barbell' },
  A: { id: 'A', title: 'Pull Up (Weighted)', type: 'bodyweight_weighted_reps' as HevyExerciseTemplate['type'], equipment: 'none' },
};
function history(seed: number): HevyWorkout[] {
  const rnd = random(seed);
  const int = (a: number, b: number) => a + Math.floor(rnd() * (b - a + 1));
  const step = [1.25, 2.5, 5, 2.2679618][int(0, 3)];
  const ratio = 0.05 + rnd() * 6;
  const n = int(1, 30);
  const move = int(0, n);
  let t = Date.UTC(2026, 0, 1);
  return Array.from({ length: n }, (_, i) => {
    t += int(1, 9) * 86_400_000;
    const at = new Date(t + int(0, 23) * 3_600_000).toISOString();
    const exercises = Object.values(TEMPLATES)
      .filter(() => rnd() > 0.2)
      .map((tpl, index) => ({
        index,
        title: tpl.title,
        exercise_template_id: tpl.id,
        sets: Array.from({ length: int(0, 4) }, (_, s) => ({
          index: s,
          type: (rnd() < 0.2 ? 'warmup' : 'normal') as 'warmup' | 'normal',
          weight_kg: rnd() < 0.05 ? null : Math.max(0, int(4, 24) * step * (i >= move && tpl.equipment === 'machine' ? ratio : 1)),
          reps: rnd() < 0.05 ? null : int(0, 35),
        })),
      }));
    return { id: `w${i}`, title: 'Day', description: null, routine_id: null, start_time: at, end_time: at, updated_at: at, exercises } as HevyWorkout;
  }).reverse();
}
const SEEDS = Array.from({ length: 120 }, (_, i) => i + 1);
function setup(seed: number) {
  const workouts = history(seed);
  const middle = workouts[Math.floor(workouts.length / 2)].start_time.slice(0, 10);
  const config = splitAt(emptyConfig(), middle, 'Old', 'New');
  return { workouts, config, rows: flattenSets(workouts, config, 'UTC', TEMPLATES) };
}

describe('for any history', () => {
  it('every set that Next proposes is a record once it is lifted', () => {
    for (const seed of SEEDS) {
      const { workouts, config, rows } = setup(seed);
      const today = '2027-06-01T10:00:00Z';
      for (const s of summarizeExercises(rows, config, TEMPLATES)) {
        for (const g of s.byGym) {
          const here = rows.filter((r) => r.templateId === s.templateId && (s.anywhere || r.gymKey === g.gymKey));
          const goal = goalFor(here)!;
          expect(goal.targets.length, `seed ${seed}`).toBeGreaterThan(0);
          for (const t of goal.targets) {
            const done = { ...workouts[0], id: 'new', start_time: today, exercises: [{ index: 0, title: s.title, exercise_template_id: s.templateId, sets: [{ index: 0, type: 'normal', weight_kg: t.weightKg, reps: t.reps }] }] } as HevyWorkout;
            const after = flattenSets([done, ...workouts], { ...config, overrides: { ...config.overrides, new: g.gymKey } }, 'UTC', TEMPLATES);
            expect(recordsIn(after, 'new').records.map((r) => r.templateId), `seed ${seed} ${s.templateId} ${t.weightKg} x ${t.reps}`).toEqual([s.templateId]);
          }
        }
      }
    }
  });

  it('no set beats the records shown, and no gym beats the overall one', () => {
    for (const seed of SEEDS) {
      const { config, rows } = setup(seed);
      for (const s of summarizeExercises(rows, config, TEMPLATES)) {
        for (const g of s.byGym) {
          const top = Math.max(...rows.filter((r) => r.templateId === s.templateId && r.gymKey === g.gymKey).map((r) => r.weightKg));
          expect(g.raw.bestWeight!.value).toBe(top);
          expect(g.raw.bestWeight!.value).toBeLessThanOrEqual(s.overall.bestWeight!.value);
        }
      }
    }
  });

  it('answering the question gives every workout a gym, on the right side of the day', () => {
    for (const seed of SEEDS) {
      const { workouts } = setup(seed);
      for (const q of suggestEquipmentChanges(flattenSets(workouts, emptyConfig(), 'UTC', TEMPLATES))) {
        const config = splitAt(emptyConfig(), q.date, 'Old', 'New');
        const name = (w: HevyWorkout) => config.gyms.find((g) => g.id === assignWorkout(w, config, 'UTC').gymId)?.name;
        for (const w of workouts) expect(name(w)).toBe(w.start_time.slice(0, 10) < q.date ? 'Old' : 'New');
      }
    }
  });

  it('an estimate of two machines survives saving and loading', () => {
    let seen = 0;
    for (const seed of SEEDS) {
      const { config, rows } = setup(seed);
      const [old, now] = config.gyms;
      for (const id of ['M1', 'M2']) {
        const e = fitMachines(sessionSeries(rows, id))?.between(old.id, now.id);
        if (!e) continue;
        seen++;
        expect(e.low).toBeLessThanOrEqual(e.ratio);
        expect(e.high).toBeGreaterThanOrEqual(e.ratio);
        const next = applyScale(config, id, now.id, [{ gymId: old.id, ratio: e.ratio }]);
        const again = parseConfig(JSON.parse(JSON.stringify(next)));
        expect(again.equipment, `seed ${seed} ratio ${e.ratio}`).toHaveLength(2);
      }
    }
    expect(seen).toBeGreaterThan(20);
  });
});

it('a barbell exercise joined with a machine one has a record per gym everywhere in the app', () => {
  const lift = (id: string, date: string, template: string, kg: number) =>
    ({ id, title: 'Day', description: null, routine_id: null, start_time: `${date}T10:00:00Z`, end_time: '', updated_at: '', exercises: [{ index: 0, title: TEMPLATES[template].title, exercise_template_id: template, sets: [{ index: 0, type: 'normal', weight_kg: kg, reps: 5 }] }] }) as HevyWorkout;
  const workouts = [lift('1', '2026-01-01', 'M1', 100), lift('2', '2026-02-01', 'M1', 50), lift('3', '2026-02-05', 'B', 60)];
  const config = { ...splitAt(emptyConfig(), '2026-01-15', 'Old', 'New'), merges: { M1: 'B' } };
  const rows = flattenSets(workouts, config, 'UTC', TEMPLATES);
  expect(summarizeExercises(rows, config, TEMPLATES)[0].anywhere).toBe(false);
  expect(recordsIn(rows, '3').records).toMatchObject([{ weightKg: 60, before: 50, hiddenBy: 100, anywhere: false }]);
});
