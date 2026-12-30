import { describe, expect, it } from 'vitest';
import { fitMachines, t975, type MachinePoint } from '../src/lib/machine';
import { closestGym, compareGyms, difference, gymIndex, pool, roughDifference, type GymDifference } from '../src/lib/difference';
import { estimate1RM } from '../src/lib/e1rm';
import { flattenSets, summarizeExercises } from '../src/lib/records';
import { splitAt } from '../src/lib/setup';
import { DEMO_CHANGE_DATE, DEMO_TEMPLATES, demoWorkouts } from '../src/lib/demo';
import { emptyConfig } from '../src/lib/types';

function random(seed: number) {
  let a = seed;
  const u = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return { u, z: () => Math.sqrt(-2 * Math.log(1 - u())) * Math.cos(2 * Math.PI * u()) };
}
const ymd = (day: number) => new Date(day * 86_400_000).toISOString().slice(0, 10);

/**
 * A lifter whose true difference between gyms is known. Strength drifts, days are good and bad, one in twenty is a deload,
 * and the sets are logged as a person would: a weight that exists on the stack, whole repetitions.
 */
function lifter(seed: number, blocks: number[], gap: number, hard: boolean): { points: MachinePoint[]; ratio: number } {
  const { u, z } = random(seed);
  const ratio = Math.exp((u() - 0.5) * 2.4);
  let strength = Math.log(60 + u() * 60);
  const slope = 0.0004 + z() * 0.0012;
  const [walk, noise] = hard ? [0.006, 0.04] : [0.002, 0.02];
  let day = 20_000;
  const points: MachinePoint[] = [];
  blocks.forEach((n, k) => {
    for (let i = 0; i < n; i++) {
      const d = i === 0 && k > 0 ? gap : 3 + Math.floor(u() * 5);
      day += d;
      strength += slope * d + walk * Math.sqrt(d) * z();
      const max = Math.exp(strength + noise * z() - (u() < 0.05 ? 0.15 : 0)) * (k % 2 ? ratio : 1);
      const kg = Math.max(2.5, Math.round((max * (0.89 - u() * 0.18)) / 2.5) * 2.5);
      let reps = 0;
      while (reps < 30 && estimate1RM(kg, reps + 1)! <= max) reps++;
      if (reps) points.push({ date: ymd(day), gymKey: k % 2 ? 'B' : 'A', e1rm: estimate1RM(kg, reps)! });
    }
  });
  return { points, ratio };
}

describe('difference between two machines, when the truth is known', () => {
  const cases: Array<[string, number[], number, boolean, number]> = [
    // blocks of sessions at A, B, A…; days between blocks; hard = noisy lifter; largest typical error allowed
    ['a move with a normal history', [20, 15], 7, false, 0.03],
    ['four sessions after five weeks off', [40, 4], 35, false, 0.035],
    ['going back and forth', [6, 5, 6, 5, 6, 5], 4, false, 0.015],
    ['a noisy lifter', [20, 15], 7, true, 0.055],
    ['a noisy lifter after three months off', [30, 20], 90, true, 0.1],
  ];
  it.each(cases)('%s: right on average, and inside the interval as often as it says', (_, blocks, gap, hard, limit) => {
    const N = 300;
    let inside = 0;
    let sum = 0;
    let square = 0;
    for (let seed = 1; seed <= N; seed++) {
      const { points, ratio } = lifter(seed * 104_729, blocks, gap, hard);
      const d = fitMachines(points)!.between('A', 'B')!;
      const error = Math.log(d.ratio / ratio);
      sum += error;
      square += error ** 2;
      if (d.low <= ratio && ratio <= d.high) inside++;
    }
    expect(inside / N).toBeGreaterThan(0.9);
    expect(Math.sqrt(square / N)).toBeLessThan(limit);
    expect(Math.abs(sum / N)).toBeLessThan(limit / 3);
  });

  it('does not mistake progress for a better machine', () => {
    // 1% stronger every week, twenty weeks at each gym, machines that load the same.
    const points = Array.from({ length: 40 }, (_, i) => ({ date: ymd(20_000 + i * 7), gymKey: i < 20 ? 'A' : 'B', e1rm: 100 * 1.01 ** i }));
    const d = fitMachines(points)!.between('A', 'B')!;
    expect(d.ratio).toBeCloseTo(1, 1);
    expect(d.low).toBeLessThan(1);
    expect(d.high).toBeGreaterThan(1);
  });
});

describe('the index is consistent', () => {
  const { points } = lifter(7, [12, 10, 8], 6, false);
  const three = points.map((p, i) => ({ ...p, gymKey: i < 12 ? 'A' : i < 22 ? 'B' : 'C' }));
  it('there and back is 1, and A to B times B to C is A to C', () => {
    const f = fitMachines(three)!;
    expect(f.between('A', 'B')!.ratio * f.between('B', 'A')!.ratio).toBeCloseTo(1, 10);
    expect(f.between('A', 'B')!.ratio * f.between('B', 'C')!.ratio).toBeCloseTo(f.between('A', 'C')!.ratio, 8);
  });
  it('does not depend on the unit or on which gym came first in the list', () => {
    const a = fitMachines(three)!.between('A', 'C')!;
    const lbs = fitMachines(three.map((p) => ({ ...p, e1rm: p.e1rm * 2.2046 })))!.between('A', 'C')!;
    expect(lbs.ratio).toBeCloseTo(a.ratio, 8);
    expect(lbs.high).toBeCloseTo(a.high, 8);
  });
  it('one deload barely moves it', () => {
    const before = fitMachines(points)!.between('A', 'B')!.ratio;
    const after = fitMachines(points.map((p, i) => (i === 11 ? { ...p, e1rm: p.e1rm * 0.6 } : p)))!.between('A', 'B')!.ratio;
    expect(Math.abs(after / before - 1)).toBeLessThan(0.02);
  });
  it('gives a rough index only through a gym in between', () => {
    const { u, z } = random(3);
    let inside = 0;
    let rough = 0;
    for (let k = 0; k < 500; k++) {
      let strength = 4;
      let day = 20_000;
      const truth = { A: 1, B: Math.exp(z() / 2), C: Math.exp(z() / 2) };
      const session = (gymKey: 'A' | 'B' | 'C', days: number) => {
        day += days;
        strength += 0.0008 * days + 0.012 * Math.sqrt(days) * z();
        return { date: ymd(day), startTime: ymd(day), workoutId: String(day), gymKey, e1rm: Math.exp(strength + 0.08 * z()) * truth[gymKey], topWeight: 1, reps: 1 };
      };
      const run = (gymKey: 'A' | 'B' | 'C', n: number, step: number) => Array.from({ length: n }, () => session(gymKey, Math.ceil(step * (0.5 + u()))));
      const series = [...run('A', 20, 10), ...run('B', 6, 17), ...run('C', 11, 9)];
      const d = roughDifference(series, 'A', 'C');
      expect(difference(series, 'A', 'C') != null).toBe(d != null && d.via == null);
      if (!d?.via) continue;
      expect(d.via).toBe('B');
      rough++;
      if (d.low <= truth.C && truth.C <= d.high) inside++;
      const without = roughDifference(series.filter((p) => p.gymKey !== 'B'), 'A', 'C');
      expect(without?.via ?? null).toBeNull();
    }
    expect(rough).toBeGreaterThan(80);
    expect(inside / rough).toBeGreaterThan(0.88);
  });
  it('says nothing with one session at a gym, or when the interval would be useless', () => {
    const p = (day: number, gymKey: string, e1rm: number) => ({ date: ymd(day), startTime: ymd(day), workoutId: String(day), gymKey, e1rm, topWeight: e1rm, reps: 1 });
    expect(difference([p(1, 'A', 50), p(8, 'A', 50), p(15, 'A', 51), p(20, 'B', 20)], 'A', 'B')).toBeNull();
    expect(difference([p(1, 'A', 50), p(8, 'A', 50), p(1500, 'B', 20), p(1508, 'B', 20)], 'A', 'B')).toBeNull();
  });
});

describe('a whole gym', () => {
  it('pools machines, never surer than with one more of the same', () => {
    expect(pool([{ ratio: 0.5, se: 0.02 }])).toBeNull();
    expect(pool([{ ratio: 0.5, se: 0.02 }, { ratio: 0.5, se: 0.02 }])).toMatchObject({ low: null, high: null });
    const same = pool([0.5, 0.5, 0.5].map((ratio) => ({ ratio, se: 0.02 })))!;
    expect(same.ratio).toBeCloseTo(0.5, 10);
    const apart = pool([0.3, 0.5, 0.8].map((ratio) => ({ ratio, se: 0.02 })))!;
    expect(apart.high! / apart.low!).toBeGreaterThan(same.high! / same.low!);
  });
  it('knows the quantiles of Student’s t', () => {
    for (const [df, t] of [[1, 12.706], [4, 2.776], [5, 2.571], [10, 2.228], [30, 2.042]]) expect(t975(df)).toBeCloseTo(t, 1);
  });
  it('finds the machines of the sample account, and that its owner came back a little weaker', () => {
    const config = splitAt(emptyConfig(), DEMO_CHANGE_DATE, 'Old', 'New');
    const [old, now] = config.gyms.map((g) => g.id);
    const templates = Object.fromEntries(DEMO_TEMPLATES.map((t) => [t.id, t]));
    const rows = flattenSets(demoWorkouts(), config, 'UTC', templates);
    const r = compareGyms(summarizeExercises(rows, config, templates, now), rows, old, now);
    expect(r.machines.map((m) => m.title)).toEqual(['T Bar Row', 'Bicep Curl (Cable)', 'Leg Press (Machine)', 'Lat Pulldown (Cable)']);
    expect(r.machines[0].ratio).toBeGreaterThan(0.27);
    expect(r.machines[0].ratio).toBeLessThan(0.36);
    const [bench] = r.checks;
    expect(bench.title).toBe('Bench Press (Barbell)');
    // The sample lifter stops for a month before the move and restarts 6% lower on the bench.
    expect(r.drift).toBeCloseTo(0.94, 1);
    expect(r.typical!.low!).toBeLessThan(r.typical!.ratio);
  });
});

describe('the gym to compare with, before anyone picks', () => {
  const machine = (via: string | null) => ({ templateId: 't', title: 'T', ratio: 0.5, low: 0.4, high: 0.6, se: 0.05, fromSessions: 5, toSessions: 5, moves: 1, via });
  const of = (over: Partial<GymDifference>): GymDifference => ({ typical: null, machines: [], clear: [], checks: [], drift: null, unknown: [], ...over });
  const clear = of({ machines: [machine(null)], clear: [machine(null)] });
  const rough = of({ machines: [machine('B')] });
  const none = of({});
  /** One session a day at each gym of the text, oldest first. */
  const days = (text: string) => [...text].map((gymKey, i) => ({ gymKey, workoutId: `w${i}`, startTime: `${ymd(20_000 + i)}T18:00:00Z` }));
  const gyms = (list: Record<string, GymDifference>) => Object.entries(list).map(([key, result]) => ({ key, result }));

  it('is the last one before this one, not the oldest', () => {
    expect(closestGym(days('AAABBBCCC'), gyms({ A: clear, B: clear }))).toBe('B');
    expect(closestGym(days('AAABBBAAACCC'), gyms({ A: clear, B: clear }))).toBe('A');
  });
  it('does not count one visit as training there', () => {
    expect(closestGym(days('AAABBBCCCACC'), gyms({ A: clear, B: clear }))).toBe('B');
  });
  it('is one with a clear index if there is one, then one with a rough index', () => {
    expect(closestGym(days('AAABBBCCC'), gyms({ A: clear, B: rough }))).toBe('A');
    expect(closestGym(days('AAABBBCCC'), gyms({ A: rough, B: none }))).toBe('A');
    expect(closestGym(days('AAABBBCCC'), gyms({ A: none, B: none }))).toBe('B');
    expect(closestGym(days('CCC'), [])).toBeNull();
  });
  it('gives a whole gym one number only from clear machines', () => {
    expect(gymIndex(rough)).toBeNull();
    expect(gymIndex(clear)?.ratio).toBe(0.5);
    expect(gymIndex(of({ ...clear, typical: { ratio: 0.7, low: null, high: null } }))?.ratio).toBe(0.7);
  });
});
