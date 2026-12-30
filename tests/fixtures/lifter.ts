import { estimate1RM } from '../../src/lib/e1rm';
import type { HevyExerciseTemplate, HevyWorkout } from '../../src/lib/types';

function random(seed: number) {
  let a = seed | 0;
  const u = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return { u, z: () => Math.sqrt(-2 * Math.log(1 - u())) * Math.cos(2 * Math.PI * u()) };
}

type Reg = 'push' | 'pull' | 'legs';
const T = (id: string, title: string, equipment: string, muscle: string, reg: Reg): HevyExerciseTemplate & { reg: Reg } => ({
  id,
  title,
  type: 'weight_reps',
  equipment,
  primary_muscle_group: muscle,
  reg,
});

export const LIFTER_POOL = [
  T('CP', 'Chest Press (Machine)', 'machine', 'chest', 'push'),
  T('PD', 'Chest Fly (Machine)', 'machine', 'chest', 'push'),
  T('SP', 'Shoulder Press (Machine)', 'machine', 'shoulders', 'push'),
  T('TP', 'Triceps Pushdown (Cable)', 'machine', 'triceps', 'push'),
  T('LP', 'Lat Pulldown (Cable)', 'machine', 'lats', 'pull'),
  T('SR', 'Seated Row (Cable)', 'machine', 'upper_back', 'pull'),
  T('TB', 'T Bar Row', 'machine', 'upper_back', 'pull'),
  T('BC', 'Bicep Curl (Cable)', 'machine', 'biceps', 'pull'),
  T('LG', 'Leg Press (Machine)', 'machine', 'quadriceps', 'legs'),
  T('LE', 'Leg Extension (Machine)', 'machine', 'quadriceps', 'legs'),
  T('LC', 'Lying Leg Curl (Machine)', 'machine', 'hamstrings', 'legs'),
  T('CR', 'Calf Press (Machine)', 'machine', 'calves', 'legs'),
  T('BB', 'Bench Press (Barbell)', 'barbell', 'chest', 'push'),
  T('DS', 'Shoulder Press (Dumbbell)', 'dumbbell', 'shoulders', 'push'),
  T('BR', 'Bent Over Row (Barbell)', 'barbell', 'upper_back', 'pull'),
  T('DC', 'Bicep Curl (Dumbbell)', 'dumbbell', 'biceps', 'pull'),
  T('SQ', 'Squat (Barbell)', 'barbell', 'quadriceps', 'legs'),
  T('RD', 'Romanian Deadlift (Barbell)', 'barbell', 'hamstrings', 'legs'),
];

export const LIFTER_TEMPLATES: Record<string, HevyExerciseTemplate> = Object.fromEntries(LIFTER_POOL.map((t) => [t.id, t]));

export interface LifterOpt {
  /** Workouts at each stay, and which gym. */
  stays: Array<[number, string]>;
  gapAtMove?: number;
  split?: 'full' | 'ul' | 'ppl';
  ratioSd?: number;
  ratio?: [number, number];
  free?: boolean;
  machines?: number;
  hard?: boolean;
  wild?: boolean;
  coarse?: boolean;
  layoff?: boolean;
  injury?: boolean;
  program?: boolean;
  beginner?: boolean;
  swap?: boolean;
  deloads?: number;
  every?: [number, number];
  layoffAtMove?: boolean;
  /** First three weeks: everything starts light and climbs 60-120%, machines and free weights alike. */
  fastBeginner?: boolean;
  /** First day at a new gym: 1-2 machines guessed 2-8x off, plus a new machine guessed 2x off. */
  wildFirstDay?: boolean;
  /** Gym C logged weights resemble early Gym A because the lifter got stronger and C reads lower. */
  cLikeEarlyA?: boolean;
  unit?: 'kg' | 'lb';
}

export interface LifterSim {
  workouts: HevyWorkout[];
  gyms: string[];
  moves: number[];
  visits: number[];
}

/** Realistic synthetic lifter with strength drift, discrete stacks, whole reps, deloads, injuries and moves. */
export function simulateLifter(seed: number, o: LifterOpt): LifterSim {
  const { u, z } = random(seed * 7919 + 13);
  const pick = <X,>(l: X[], n: number) =>
    [...l]
      .map((x) => [u(), x] as [number, X])
      .sort((a, b) => a[0] - b[0])
      .slice(0, n)
      .map((x) => x[1]);
  const split = o.split ?? (['full', 'ul', 'ppl'] as const)[Math.floor(u() * 3)];
  const regs: Reg[] = ['push', 'pull', 'legs'];
  const use = regs.flatMap((r) => [
    ...pick(
      LIFTER_POOL.filter((p) => p.reg === r && p.equipment === 'machine'),
      o.machines ?? 2 + Math.floor(u() * 2),
    ),
    ...(o.free === false ? [] : pick(LIFTER_POOL.filter((p) => p.reg === r && p.equipment !== 'machine'), 1)),
  ]);
  const days: Array<typeof use> =
    split === 'ppl' ? regs.map((r) => use.filter((e) => e.reg === r)) : split === 'ul' ? [use.filter((e) => e.reg !== 'legs'), use.filter((e) => e.reg === 'legs')] : [use];
  const [walk, noise] = o.wild ? [0.012, 0.08] : o.hard ? [0.006, 0.05] : [0.0025, 0.025];
  const base = new Map(use.map((e) => [e.id, Math.log(e.equipment === 'dumbbell' ? 25 : 60 + u() * 60)]));
  const grow = o.cLikeEarlyA ? 0.0013 : 0.0005;
  const slope = new Map(use.map((e) => [e.id, (o.beginner ? 0.003 : grow) + z() * 0.0007]));
  const reps = new Map(use.map((e) => [e.id, 6 + Math.floor(u() * 8)]));
  const step = o.coarse ? 7 : o.unit === 'lb' ? 2.2679618 : 2.5;
  const m = new Map<string, number>();
  const effect = (g: string, id: string) => {
    if (LIFTER_TEMPLATES[id].equipment !== 'machine' || g === 'A') return 0;
    const k = g + id;
    if (o.cLikeEarlyA && !m.has(k)) m.set(k, g === 'C' ? -0.0013 * 380 + 0.12 * z() : 0.35 + 0.2 * z());
    if (!m.has(k)) m.set(k, u() < 0.12 ? 0 : o.ratio ? Math.log(1 - o.ratio[0] - u() * (o.ratio[1] - o.ratio[0])) * (u() < 0.8 ? 1 : -1) : z() * (o.ratioSd ?? 0.5));
    return m.get(k)!;
  };
  const out: HevyWorkout[] = [];
  const gyms: string[] = [];
  const moves: number[] = [];
  const visits: number[] = [];
  let day = 19_000;
  let n = 0;
  let body = 0;
  let deload = 0;
  let hurt: Reg | null = null;
  let hurtFrom = -1;
  let hurtTo = -1;
  const total = o.stays.reduce((s, x) => s + x[0], 0);
  const mid = Math.floor(total * (0.35 + u() * 0.3));
  if (o.injury) {
    hurt = regs[Math.floor(u() * 3)];
    hurtFrom = mid;
    hurtTo = mid + 12 + Math.floor(u() * 14);
  }
  const swapId = pick(
    use.filter((e) => e.equipment === 'machine'),
    1,
  )[0].id;
  const swapBy = Math.log(u() < 0.5 ? 0.5 : 1.6);
  const seen = new Map<string, number>();
  const ramp = new Map(LIFTER_POOL.map((e) => [e.id, Math.max(0.2, 0.47 + 0.32 * u() + 0.12 * z())]));
  const began = new Map<string, number>();
  const [lo, hi] = o.every ?? [1, 4];

  o.stays.forEach(([count, g], k) => {
    const isVisit = count <= 3 && k > 0 && k < o.stays.length - 1 && o.stays[k - 1][1] === o.stays[k + 1][1];
    if (k > 0) (isVisit || (o.stays[k - 1][0] <= 3 && k > 1 && o.stays[k - 2][1] === g) ? visits : moves).push(n);
    for (let i = 0; i < count; i++) {
      let gap = lo + Math.floor(u() * (hi - lo + 1));
      if (i === 0 && k > 0 && !isVisit) gap = o.gapAtMove ?? 3 + Math.floor(u() * 8);
      if (o.layoff && n === mid) {
        gap = 45 + Math.floor(u() * 80);
        body -= 0.05 + u() * 0.15;
      }
      if (o.layoffAtMove && i === 0 && k > 0) {
        gap = 30 + Math.floor(u() * 60);
        body -= 0.04 + u() * 0.1;
      }
      day += gap;
      body += 0.0015 * Math.sqrt(gap) * z();
      if (body < 0 && !o.injury) body += Math.min(-body, 0.002 * Math.min(gap, 7));
      if (deload > 0) deload--;
      else if (u() < (o.deloads ?? 0.02)) deload = days.length;
      const list = [...days[n % days.length]];
      const off = new Map<string, number>();
      if (o.wildFirstDay && k > 0 && i === 0 && !isVisit) {
        for (const e of pick(
          list.filter((x) => x.equipment === 'machine'),
          1 + Math.floor(u() * 2),
        )) {
          off.set(e.id, (u() < 0.75 ? -1 : 1) * Math.log(2 + (u() < 0.3 ? 6 * u() : u())));
        }
        const fresh = pick(
          LIFTER_POOL.filter((p) => p.equipment === 'machine' && list.some((x) => x.reg === p.reg) && !days.flat().includes(p)),
          1,
        )[0];
        if (fresh) {
          list.push(fresh);
          base.set(fresh.id, Math.log(60 + u() * 60));
          slope.set(fresh.id, 0.0005);
          reps.set(fresh.id, 10);
          off.set(fresh.id, (u() < 0.5 ? -1 : 1) * Math.log(2));
        }
      }
      const exercises = list
        .filter((e) => u() > 0.12 || off.has(e.id))
        .map((e, index) => {
          base.set(e.id, base.get(e.id)! + (slope.get(e.id)! * gap + walk * Math.sqrt(gap) * z()) / (o.beginner ? 1 + n / 40 : 1));
          const key = g + e.id;
          const c = (seen.get(key) ?? 0) + 1;
          seen.set(key, c);
          const learn = e.equipment === 'machine' && k > 0 ? -0.12 * u() * Math.exp(-(c - 1) / 1.5) : 0;
          let s = base.get(e.id)! + body + noise * z() + effect(g, e.id) + learn - (deload > 0 ? 0.15 : 0);
          s += off.get(e.id) ?? 0;
          if (o.fastBeginner) {
            if (!began.has(e.id)) began.set(e.id, day);
            s -= ramp.get(e.id)! * Math.exp(-(day - began.get(e.id)!) / 8);
          }
          if (hurt && e.reg === hurt && n >= hurtFrom && n < hurtTo) s -= 0.45;
          if (o.swap && e.id === swapId && n >= mid) s += swapBy;
          const max = Math.exp(s);
          const r0 = o.program && n >= mid ? (reps.get(e.id)! > 9 ? 5 : 13) : reps.get(e.id)!;
          const bias = o.program && n >= mid ? 1 + 0.05 * z() * 0.8 : 1;
          const target = Math.max(1, r0 + Math.floor(u() * 3) - 1);
          let kg = Math.max(step, Math.round((max * bias * (estimate1RM(1, target) ? 1 / estimate1RM(1, target)! : 0.75) * (0.97 + u() * 0.03)) / step) * step);
          let r = 0;
          while (r < 30 && estimate1RM(kg, r + 1)! <= max * bias) r++;
          if (r === 0) {
            kg = Math.max(step, kg - step);
            r = 1;
          }
          return {
            index,
            title: e.title,
            exercise_template_id: e.id,
            superset_id: null,
            sets: [0, 1, 2].map((x) => ({ index: x, type: 'normal', weight_kg: kg, reps: Math.max(1, r - x), rpe: null })),
          };
        });
      const at = new Date(day * 86_400_000 + 18 * 3_600_000).toISOString();
      out.push({ id: `w${n}`, title: 'Day', description: null, routine_id: null, start_time: at, end_time: at, exercises });
      gyms.push(g);
      n++;
    }
  });
  return { workouts: out, gyms, moves, visits };
}
