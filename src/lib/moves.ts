/**
 * Finds gym changes, rough-date boundary errors, short visits and recent moves in a training history.
 *
 * Model:
 *   For exercise j, session i on day t_i:
 *     ln e1RM = level_j + strength_j(t_i) + machine_j(gym) + noise
 *
 *   1. Propose cuts inside each assigned-gym stream with dynamic programming over all machine
 *      exercises at once. Each exercise tracks up to 3 hypotheses (real level, off day, odd session)
 *      so a wild exploratory first session at a new gym costs once and never locks the level.
 *   2. Join adjacent stretches with a hierarchical Bayesian test:
 *      - Fits linear trend + random walk + gym offset with Student's t tails (all sessions at once).
 *      - Separates gym differences from shared body/strength drift, regional injuries (push/pull/legs),
 *        programme/rep-range changes and single-machine swaps.
 *      - Free weights only follow the body/injury terms, so they anchor strength and never vote for a move.
 *      - Also covers gyms where every machine shifts uniformly in the same direction (e.g. lb vs kg stacks).
 *   3. Pin each surviving boundary to its best workout within +/-8 workouts, keeping the 90% credible window.
 *   4. Scan inside each settled stretch for short visits elsewhere (up to 6 workouts within 21 days)
 *      and very recent moves at the end of history (1-2 workouts).
 *   5. Compare non-adjacent stretches (and boundary-adjacent stretches across user-assigned streams)
 *      through a joint multi-gym fit across everything in between, recognising returns (A -> B -> A)
 *      and rough-date spills without false matches across long uninformative gaps.
 */
import { estimate1RM } from './e1rm';
import { NO_GYM_KEY, type SetRow } from './records';
import { median } from './stats';
import type { HevyExerciseTemplate } from './types';

export const MOVE_PARAMS = {
  hazardDays: 600, // one move every 600 days
  q: 0.005 ** 2, // drift of strength per day
  slope: 0.0015, // progress per day while following one stretch (matches machine.ts)
  trend: 0.0015,
  trendFast: 0.02, // wider linear trend prior for fast learners / beginners
  learn: [0.08, 0.35] as [number, number], // first-session settling rate, estimated per lifter
  noise: 0.03,
  noiseDf: 4,
  level: 0.8, // prior sd of an exercise's log level
  odd: 0.03,
  oddSd: 0.8, // sessions that say nothing about strength (typing error, one-arm guess)
  oddFirst: 0.2, // same, on the very first session of a machine in a stretch
  off: 0.08,
  offSd: 0.2, // light or bad days
  tail: 5, // Student's t degrees of freedom
  rho: 0.75, // share of machines that really differ between two gyms
  eps: 0.01, // chance one exercise changes by itself on a given day
  slab: [
    [0.15, 0.35],
    [0.4, 0.45],
    [0.9, 0.2],
  ] as Array<[number, number]>, // [sd, weight] mixture for machine shift magnitudes
  even: 0.5,
  evenSd: 0.5,
  evenTight: 0.02,
  evenSpread: 0.15, // gyms where all machines shift by roughly the same factor (unit/pulley conversion or brand offset)
  body0: 0.06,
  bodyGap: 0.15,
  bodyDays: 45,
  bodyWide: 0.02,
  bodyYoung: 0.6,
  youngDays: 30,
  bodyWideSd: 0.6, // heavy-tailed body prior for large shared shifts (illness, fast beginner ramp)
  injury: 0.03,
  injurySd: 0.35, // regional injury (both drop and recovery)
  reps: 0.05, // extra variance from rep-range / programme switches
  same: 0.3, // prior that a distant stretch returns to an earlier gym
  sure: Math.log(9), // log-odds threshold to keep two adjacent stretches apart
  alike: Math.log(3), // positive evidence needed to merge two distant stretches
  lenient: 2, // DP proposal slack before the Step 2 hierarchical test
  trip: 1 / 100, // prior that a workout starts a short visit elsewhere
  tripMax: 6, // max workouts in a short visit
  tripDays: 21, // max calendar span of a short visit
  live: 50,
  prune: 25,
  near: 30, // sessions on each side that inform a cut
  unfit: 0.15, // share of far residuals that marks alternating / unsegmentable gyms
};

export interface WorkoutSummary {
  id: string;
  date: string;
  startTime: string;
  title: string;
  gymKey: string;
}

export interface LoggedSet {
  workoutId: string;
  date: string;
  weightKg: number;
  reps: number;
  e1rm: number;
}

export interface ShiftSummary {
  templateId: string;
  title: string;
  free: boolean;
  /** ln(after / before) from the trend + random-walk + Student's t fit. */
  delta: number;
  /** Standard error of delta. */
  se: number;
  /** exp(delta): kilograms after per kilogram before at equal effort. */
  ratio: number;
  before: number;
  after: number;
  beforeDate: string;
  afterDate: string;
  lastSet: LoggedSet;
  firstSet: LoggedSet;
  sessions: [number, number];
  /** Clearly shifted beyond session noise and rep-range changes. */
  changed: boolean;
}

export interface Stretch {
  from: number;
  to: number;
  gym: number;
  /** Gym the user currently assigned to these workouts (or NO_GYM_KEY). */
  given: string;
  /** Existing user gym whose machines match this stretch; null if none. */
  looks: string | null;
}

export interface BoundaryOption {
  index: number;
  workoutId: string;
  date: string;
  share: number;
}

export interface MoveFinding {
  index: number;
  workoutId: string;
  date: string;
  eve: string;
  window: [string, string];
  windowWorkouts: BoundaryOption[];
  sharp: number;
  score: number;
  kind: 'move' | 'recent';
  from: number;
  to: number;
  /** The gym on the right matches an earlier stretch (A -> B -> A). */
  back: boolean;
  /** Stream (assigned gymKey) where this cut was found. */
  given: string;
  /** If the stretch on the right matches another existing user gym (rough date). */
  looksAfter: string | null;
  /** If the stretch on the left matches another existing user gym (rough date). */
  looksBefore: string | null;
  /** Workout index ranges for the stretches immediately on each side of the cut. */
  beforeRange: [number, number];
  afterRange: [number, number];
  shifts: ShiftSummary[];
}

export interface VisitFinding {
  from: number;
  to: number;
  workoutIds: string[];
  dates: [string, string];
  eve: string;
  score: number;
  at: number;
  gym: number;
  given: string;
  looks: string | null;
  shifts: ShiftSummary[];
}

export interface GymFindings {
  /** At least one stream goes back and forth too often for date ranges to describe. */
  mixed: boolean;
  /** Assigned gym keys (or NO_GYM_KEY) whose workouts alternate too fast for date ranges. */
  mixedStreams: string[];
  workouts: WorkoutSummary[];
  stretches: Stretch[];
  moves: MoveFinding[];
  visits: VisitFinding[];
  gyms: number;
}

interface Pt {
  w: number;
  t: number;
  y: number;
  e1rm: number;
  weightKg: number;
  reps: number;
}
interface Ex {
  id: string;
  title: string;
  region: string;
  free: boolean;
  pts: Pt[];
  v: number;
}
interface W {
  id: string;
  date: string;
  startTime: string;
  title: string;
  t: number;
  key: string;
  m: number[][]; // [exIdx, ptIdx]
}

const REGION: Record<string, string> = {
  chest: 'push',
  shoulders: 'push',
  triceps: 'push',
  upper_back: 'pull',
  lats: 'pull',
  biceps: 'pull',
  forearms: 'pull',
  traps: 'pull',
  lower_back: 'pull',
  quadriceps: 'legs',
  hamstrings: 'legs',
  glutes: 'legs',
  calves: 'legs',
  abductors: 'legs',
  adductors: 'legs',
};

/** Fallback region from exercise title when Hevy templates are absent (e.g. bare CSV or failed template fetch). */
const REGION_WORDS: Array<[RegExp, string]> = [
  [/\b(leg|legs|squat|calf|calves|hip|glute|hamstring|quad|lunge|deadlift|thigh|adduct\w*|abduct\w*|pierna|sentadilla|gemelo|femoral|gl[uú]teo)/i, 'legs'],
  [/\b(chest|bench|fly|pec|shoulder|overhead|lateral raise|front raise|tricep|pushdown|dip|push|press|pecho|hombro|tr[ií]ceps)/i, 'push'],
  [/\b(row|lat|pull|pulldown|pullover|chin|curl|bicep|rear delt|face pull|shrug|back|remo|jal[oó]n|espalda|b[ií]ceps)/i, 'pull'],
];

const regionOf = (id: string, title: string, muscle?: string) => REGION[muscle ?? ''] ?? REGION_WORDS.find(([re]) => re.test(title))?.[1] ?? id;

function prepare(rows: SetRow[], templates: Record<string, HevyExerciseTemplate>): { W: W[]; ex: Ex[]; learn: number } {
  const ws = new Map<string, { id: string; date: string; start: string; title: string; key: string }>();
  const by = new Map<string, { title: string; free: boolean; added: boolean; s: Map<string, { e1rm: number; weightKg: number; reps: number }> }>();
  for (const r of rows) {
    if (!ws.has(r.workoutId)) ws.set(r.workoutId, { id: r.workoutId, date: r.date, start: r.startTime, title: r.workoutTitle, key: r.gymKey });
    let e = by.get(r.templateId);
    if (!e) by.set(r.templateId, (e = { title: r.exerciseTitle, free: true, added: false, s: new Map() }));
    if (!r.anywhere) e.free = false;
    if (r.added) e.added = true;
    const v = estimate1RM(r.weightKg, r.reps) ?? 0;
    const c = e.s.get(r.workoutId);
    if (v > 0 && (!c || v > c.e1rm)) e.s.set(r.workoutId, { e1rm: v, weightKg: r.weightKg, reps: r.reps });
  }
  const list = [...ws.values()].sort((a, b) => (a.start < b.start ? -1 : a.start > b.start ? 1 : 0));
  const at = new Map(list.map((w, i) => [w.id, i]));
  const W: W[] = list.map((w) => ({ id: w.id, date: w.date, startTime: w.start, title: w.title, t: Date.parse(w.date) / 86_400_000, key: w.key, m: [] }));
  const ex: Ex[] = [];
  for (const [id, e] of by) {
    if (e.added || e.s.size < 2) continue;
    const pts: Pt[] = [...e.s]
      .map(([wid, p]) => {
        const wi = at.get(wid)!;
        return { w: wi, t: W[wi].t, y: Math.log(p.e1rm), e1rm: p.e1rm, weightKg: p.weightKg, reps: p.reps };
      })
      .sort((a, b) => a.w - b.w);
    const mid = median(pts.map((p) => p.y));
    for (const p of pts) p.y -= mid;
    // Someone who alternates gyms jumps every session: the quietest lag among 1, 2, 3 estimates the true noise.
    const n = pts.length - 1;
    const s2 = Math.min(
      ...[1, 2, 3]
        .filter((k) => k === 1 || pts.length >= k + 6)
        .map((k) => (1.4826 * median(pts.slice(k).map((p, i) => Math.abs(p.y - pts[i].y)))) ** 2 / 2),
    );
    const v = Math.max(
      0.025 ** 2,
      Math.min(0.12 ** 2, (MOVE_PARAMS.noiseDf * MOVE_PARAMS.noise ** 2 + n * s2) / (MOVE_PARAMS.noiseDf + n)),
    );
    ex.push({ id, title: e.title, region: regionOf(id, e.title, templates[id]?.primary_muscle_group), free: e.free, pts, v });
  }
  ex.forEach((e, j) => {
    if (!e.free) e.pts.forEach((p, i) => W[p.w].m.push([j, i]));
  });
  const steps = ex.flatMap((e) => e.pts.slice(1, 7).map((p, i) => ((p.y - e.pts[i].y) ** 2 - 2 * e.v) * (i + 1) ** 2));
  const learn = steps.length
    ? Math.min(MOVE_PARAMS.learn[1], Math.max(MOVE_PARAMS.learn[0], 1.48 * Math.sqrt(Math.max(0, median(steps)))))
    : MOVE_PARAMS.learn[1];
  return { W, ex, learn };
}

const LN2PI = Math.log(2 * Math.PI);
const LN_REAL = Math.log(1 - MOVE_PARAMS.odd - MOVE_PARAMS.off);
const COMP = 3; // hypotheses kept per exercise (real level, off day, odd session)
const tw = new Float64Array(3 * COMP);
const tm = new Float64Array(3 * COMP);
const tp = new Float64Array(3 * COMP);

/**
 * Tracks the level of every exercise in one stretch, session by session.
 * Keeps up to 3 Gaussian hypotheses so an exploratory first session never locks the level.
 */
class Levels {
  /** Squared standardised residual of the last added session. */
  z = 0;
  n: Uint8Array;
  k: Uint16Array;
  t: Float64Array;
  w: Float64Array;
  m: Float64Array;
  p: Float64Array;
  constructor(
    J: number,
    private learn: number,
  ) {
    this.n = new Uint8Array(J);
    this.k = new Uint16Array(J);
    this.t = new Float64Array(J);
    this.w = new Float64Array(J * COMP);
    this.m = new Float64Array(J * COMP);
    this.p = new Float64Array(J * COMP);
  }
  /** −ln p of one more session. */
  add(j: number, y: number, t: number, v: number): number {
    const a = j * COMP;
    const k = this.k[j];
    let extra = 0;
    if (k === 0) {
      this.n[j] = 1;
      this.w[a] = 1;
      this.m[a] = 0;
      this.p[a] = MOVE_PARAMS.level ** 2;
    } else {
      const g = Math.max(t - this.t[j], 0.5);
      extra = MOVE_PARAMS.q * g + (MOVE_PARAMS.slope * g) ** 2 + (this.learn / k) ** 2;
    }
    this.t[j] = t;
    this.k[j] = k + 1;
    this.z = k ? (y - this.m[a]) ** 2 / (this.p[a] + extra + v) : 0;
    if (this.n[j] === 1 && k >= 4) {
      const pp = this.p[a] + extra;
      const s = pp + v;
      const e = y - this.m[a];
      if (e * e < 6 * s) {
        const K = pp / s;
        this.m[a] += K * e;
        this.p[a] = pp * (1 - K);
        return 0.5 * (Math.log(s) + LN2PI + (e * e) / s) - LN_REAL;
      }
    }
    const odd = k === 0 ? MOVE_PARAMS.oddFirst : MOVE_PARAMS.odd;
    let sum = 0;
    let n = 0;
    for (let i = 0; i < this.n[j]; i++) {
      const pp = this.p[a + i] + extra;
      const e = y - this.m[a + i];
      for (let h = 0; h < 3; h++) {
        const s = pp + (h === 0 ? v : h === 1 ? MOVE_PARAMS.offSd ** 2 : MOVE_PARAMS.oddSd ** 2);
        const f = (this.w[a + i] * (h === 0 ? 1 - odd - MOVE_PARAMS.off : h === 1 ? MOVE_PARAMS.off : odd) * Math.exp((-e * e) / (2 * s))) / Math.sqrt(s);
        const K = pp / s;
        tw[n] = f;
        tm[n] = this.m[a + i] + K * e;
        tp[n] = pp * (1 - K);
        n++;
        sum += f;
      }
    }
    if (!(sum > 0)) sum = 1e-300;
    let kept = 0;
    let mass = 0;
    for (; kept < COMP; kept++) {
      let b = -1;
      for (let i = 0; i < n; i++) if (tw[i] > (b < 0 ? 0 : tw[b])) b = i;
      if (b < 0 || (kept > 0 && tw[b] < 0.004 * sum)) break;
      this.w[a + kept] = tw[b];
      this.m[a + kept] = tm[b];
      this.p[a + kept] = tp[b];
      mass += tw[b];
      tw[b] = -1;
    }
    for (let i = 0; i < kept; i++) this.w[a + i] /= mass;
    this.n[j] = kept;
    return -Math.log(sum) + 0.5 * LN2PI;
  }
}

const hazard = (gap: number) => -Math.log(1 - Math.exp(-Math.max(gap, 0.5) / MOVE_PARAMS.hazardDays));

/** Best segmentation of machine sessions, pruning starts that fall too far behind. */
function propose(W: W[], ex: Ex[], idx: number[], learn: number): number[] {
  const back = new Int32Array(idx.length + 1).fill(-1);
  let live = [{ s: 0, cost: 0, l: new Levels(ex.length, learn) }];
  for (let i = 0; i < idx.length; i++) {
    const w = W[idx[i]];
    for (const c of live) for (const [j, a] of w.m) c.cost += c.l.add(j, ex[j].pts[a].y, w.t, ex[j].v);
    let best = live[0];
    for (const c of live) if (c.cost < best.cost) best = c;
    back[i + 1] = best.s;
    if (i + 1 < idx.length) {
      live = live.filter((c) => c.cost <= best.cost + MOVE_PARAMS.prune);
      if (live.length > MOVE_PARAMS.live) {
        live.sort((a, b) => a.cost - b.cost);
        live.length = MOVE_PARAMS.live;
      }
      live.push({ s: i + 1, cost: best.cost + hazard(W[idx[i + 1]].t - w.t) - MOVE_PARAMS.lenient, l: new Levels(ex.length, learn) });
    }
  }
  const cuts: number[] = [];
  for (let e = idx.length; e > 0; e = back[e]) if (back[e] > 0) cuts.push(back[e]);
  return cuts.reverse();
}

interface Fit {
  m: number[];
  cov: number[][];
  far: number;
}

/**
 * Joint fit of one exercise across K stretches:
 *   ln e1RM = trend * t + random walk + gym offset + Student's t noise.
 * Fitted simultaneously by IRLS with tridiagonal smoothing (O(n) per iteration).
 */
function fit(y: number[], t: number[], g: number[], K: number, v: number, learn: number, trend: number, seen = 0): Fit | null {
  const n = y.length;
  const inc = new Float64Array(n);
  const w = new Float64Array(n).fill(1 / v);
  const piv = new Float64Array(n);
  for (let i = 1; i < n; i++) inc[i] = 1 / (MOVE_PARAMS.q * Math.max(t[i] - t[i - 1], 0.5) + (learn / (seen + i)) ** 2);
  const mid = (t[0] + t[n - 1]) / 2;
  const cols: Float64Array[] = [Float64Array.from(t, (x) => x - mid)];
  for (let k = 1; k < K; k++) cols.push(Float64Array.from(g, (x) => (x === k ? 1 : 0)));
  const all = [Float64Array.from(y), ...cols];
  const rough = all.map(() => new Float64Array(n));
  const q = cols.length;
  let beta: number[] = [];
  let inv: number[][] = [];
  let far = 0;
  for (let it = 0; it < 8; it++) {
    for (let i = 0; i < n; i++) {
      const d = w[i] + inc[i] + (i + 1 < n ? inc[i + 1] : 0);
      piv[i] = i ? d - (inc[i] * inc[i]) / piv[i - 1] : d;
    }
    for (let c = 0; c <= q; c++) {
      const a = all[c];
      const x = rough[c];
      for (let i = 0; i < n; i++) x[i] = a[i] * w[i] + (i ? (inc[i] / piv[i - 1]) * x[i - 1] : 0);
      x[n - 1] /= piv[n - 1];
      for (let i = n - 2; i >= 0; i--) x[i] = (x[i] + inc[i + 1] * x[i + 1]) / piv[i];
      for (let i = 0; i < n; i++) x[i] = a[i] - x[i];
    }
    const M = cols.map((a, r) =>
      cols.map((_, c) => {
        let s = r === c ? (r === 0 ? 1 / trend ** 2 : 0.25) : 0;
        const x = rough[c + 1];
        for (let i = 0; i < n; i++) s += a[i] * w[i] * x[i];
        return s;
      }),
    );
    const b = cols.map((a) => {
      let s = 0;
      for (let i = 0; i < n; i++) s += a[i] * w[i] * rough[0][i];
      return s;
    });
    const z = invert(M);
    if (!z) return null;
    inv = z;
    beta = z.map((r) => r.reduce((s, x, i) => s + x * b[i], 0));
    let change = 0;
    far = 0;
    for (let i = 0; i < n; i++) {
      let r = rough[0][i];
      for (let c = 0; c < q; c++) r -= beta[c] * rough[c + 1][i];
      const z2 = (r * r) / v;
      const nw = (MOVE_PARAMS.tail + 1) / (MOVE_PARAMS.tail + z2) / v;
      if (z2 > 12) far++;
      change = Math.max(change, Math.abs(nw - w[i]) * v);
      w[i] = nw;
    }
    if (change < 0.02) break;
  }
  const more = (MOVE_PARAMS.tail + 3) / (MOVE_PARAMS.tail + 1);
  return {
    m: [0, ...beta.slice(1)],
    cov: [new Array<number>(K).fill(0), ...inv.slice(1).map((r) => [0, ...r.slice(1).map((x) => x * more)])],
    far,
  };
}

function invert(m: number[][]): number[][] | null {
  const n = m.length;
  const a = m.map((r, i) => [...r, ...r.map((_, j) => (i === j ? 1 : 0))]);
  for (let i = 0; i < n; i++) {
    const p = a[i][i];
    if (!(p > 1e-12)) return null;
    for (let j = 0; j < 2 * n; j++) a[i][j] /= p;
    for (let k = 0; k < n; k++) {
      if (k === i || a[k][i] === 0) continue;
      const f = a[k][i];
      for (let j = 0; j < 2 * n; j++) a[k][j] -= f * a[i][j];
    }
  }
  return a.map((r) => r.slice(n));
}

const G = 0.04;
const U = Array.from({ length: 81 }, (_, i) => (i - 40) * G);
const SQRT2PI = Math.sqrt(2 * Math.PI);
const pdf = (x: number, v: number) => Math.exp((-x * x) / (2 * v)) / (SQRT2PI * Math.sqrt(v));
const KERNEL = U.map((_, i) => pdf(i * G, MOVE_PARAMS.injurySd ** 2) * G);
const EVEN = U.map((_, i) => pdf(i * G, MOVE_PARAMS.evenSd ** 2) * G);
const SLAB_V = MOVE_PARAMS.slab.map(([sd]) => sd * sd);
const SLAB_W = MOVE_PARAMS.slab.map(([, wt]) => wt);

interface ShiftInput {
  region: string;
  free: boolean;
  d: number;
  v: number;
  alone: number;
}

/** Log Bayes factor: ln P(shifts | two gyms) − ln P(shifts | one gym + body/injury). */
export function evidence(list: ShiftInput[], gap: number, wide = MOVE_PARAMS.bodyWide): number {
  if (!list.some((s) => !s.free)) return 0;
  const sb = MOVE_PARAMS.body0 + MOVE_PARAMS.bodyGap * (1 - Math.exp(-gap / MOVE_PARAMS.bodyDays));
  const sb2 = sb * sb;
  const bw2 = MOVE_PARAMS.bodyWideSd ** 2;
  const evenTight2 = MOVE_PARAMS.evenTight ** 2;
  const evenSpread2 = MOVE_PARAMS.evenSpread ** 2;
  const regionIndex = new Map<string, number>();
  const byRegion: ShiftInput[][] = [];
  for (const s of list) {
    let ri = regionIndex.get(s.region);
    if (ri === undefined) {
      ri = byRegion.length;
      regionIndex.set(s.region, ri);
      byRegion.push([]);
    }
    byRegion[ri].push(s);
  }
  const nU = U.length;
  const total = [0, 0];
  const g = byRegion.map(() => [new Float64Array(nU), new Float64Array(nU)]);
  const tops = byRegion.map(() => [-Infinity, -Infinity]);
  const M = new Float64Array(nU);
  const MT = new Float64Array(nU);
  const F = new Float64Array(nU);

  for (let ri = 0; ri < byRegion.length; ri++) {
    const g0 = g[ri][0];
    const g1 = g[ri][1];
    for (const s of byRegion[ri]) {
      const v = s.v + (G * G) / 4;
      const c0 = 1 / (SQRT2PI * Math.sqrt(v));
      const inv0 = -0.5 / v;
      const cT = 1 / (SQRT2PI * Math.sqrt(v + evenTight2));
      const invT = -0.5 / (v + evenTight2);
      const cE = 1 / (SQRT2PI * Math.sqrt(v + evenSpread2));
      const invE = -0.5 / (v + evenSpread2);
      const cs0 = SLAB_W[0] / (SQRT2PI * Math.sqrt(v + SLAB_V[0]));
      const invs0 = -0.5 / (v + SLAB_V[0]);
      const cs1 = SLAB_W[1] / (SQRT2PI * Math.sqrt(v + SLAB_V[1]));
      const invs1 = -0.5 / (v + SLAB_V[1]);
      const cs2 = SLAB_W[2] / (SQRT2PI * Math.sqrt(v + SLAB_V[2]));
      const invs2 = -0.5 / (v + SLAB_V[2]);
      const oneA = 1 - s.alone;
      const oneR = 1 - MOVE_PARAMS.rho;
      for (let u = 0; u < nU; u++) {
        const x = s.d - U[u];
        const x2 = x * x;
        const none = c0 * Math.exp(x2 * inv0);
        const slab = cs0 * Math.exp(x2 * invs0) + cs1 * Math.exp(x2 * invs1) + cs2 * Math.exp(x2 * invs2);
        const one = Math.log(oneA * none + s.alone * slab + 1e-300);
        g0[u] += one;
        if (s.free) {
          g1[u] += one;
          F[u] += one;
        } else {
          g1[u] += Math.log(oneR * none + MOVE_PARAMS.rho * slab + 1e-300);
          M[u] += Math.log(0.9 * cE * Math.exp(x2 * invE) + 0.1 * slab + 1e-300);
          MT[u] += Math.log(0.9 * cT * Math.exp(x2 * invT) + 0.1 * slab + 1e-300);
        }
      }
    }
    for (let h = 0; h < 2; h++) {
      const arr = g[ri][h];
      let top = -Infinity;
      for (let u = 0; u < nU; u++) if (arr[u] > top) top = arr[u];
      tops[ri][h] = top;
      for (let u = 0; u < nU; u++) arr[u] = Math.exp(arr[u] - top);
    }
  }

  const pb = new Float64Array(nU);
  const cSb = (1 - wide) / (SQRT2PI * sb);
  const invSb = -0.5 / sb2;
  const cBw = wide / (SQRT2PI * MOVE_PARAMS.bodyWideSd);
  const invBw = -0.5 / bw2;
  for (let b = 0; b < nU; b++) {
    const x2 = U[b] * U[b];
    pb[b] = (cSb * Math.exp(x2 * invSb) + cBw * Math.exp(x2 * invBw)) * G;
  }

  for (let h = 0; h < 2; h++) {
    let sum = 0;
    for (let b = 0; b < nU; b++) {
      let prod = pb[b];
      for (let ri = 0; ri < byRegion.length; ri++) {
        let inj = 0;
        const x = g[ri][h];
        for (let u = 0; u < nU; u++) inj += KERNEL[u > b ? u - b : b - u] * x[u];
        prod *= (1 - MOVE_PARAMS.injury) * x[b] + MOVE_PARAMS.injury * inj;
      }
      sum += prod;
    }
    total[h] = Math.log(sum + 1e-300) + tops.reduce((a, s) => a + s[h], 0);
  }

  let tm = -Infinity;
  let tmt = -Infinity;
  let tf = -Infinity;
  for (let u = 0; u < nU; u++) {
    if (M[u] > tm) tm = M[u];
    if (MT[u] > tmt) tmt = MT[u];
    if (F[u] > tf) tf = F[u];
  }
  for (let u = 0; u < nU; u++) {
    M[u] = Math.exp(M[u] - tm);
    MT[u] = Math.exp(MT[u] - tmt);
    F[u] = Math.exp(F[u] - tf);
  }
  let sumLoose = 0;
  let sumTight = 0;
  for (let b = 0; b < nU; b++) {
    let allL = 0;
    let allT = 0;
    for (let u = 0; u < nU; u++) {
      const k = EVEN[u > b ? u - b : b - u];
      allL += k * M[u];
      allT += k * MT[u];
    }
    const base = pb[b] * F[b];
    sumLoose += base * allL;
    sumTight += base * allT;
  }
  const evenL = Math.log(sumLoose + 1e-300) + tm + tf;
  const evenT = Math.log(sumTight + 1e-300) + tmt + tf;
  const evenTop = Math.max(evenL, evenT);
  const even = evenTop + Math.log(0.5 * Math.exp(evenL - evenTop) + 0.5 * Math.exp(evenT - evenTop));
  const top = Math.max(even, total[1]);
  return top + Math.log(MOVE_PARAMS.even * Math.exp(even - top) + (1 - MOVE_PARAMS.even) * Math.exp(total[1] - top)) - total[0];
}

const pair = (a: number, b: number) => (a < b ? `${a},${b}` : `${b},${a}`);

/** Sessions near a change of gym: the rest say little about it and cost time. */
function around(pts: Pt[], label: Int32Array): Pt[] {
  const keep = new Uint8Array(pts.length);
  for (let i = 1; i < pts.length; i++) {
    if (label[pts[i].w] !== label[pts[i - 1].w]) {
      for (let k = Math.max(0, i - MOVE_PARAMS.near); k < Math.min(pts.length, i + MOVE_PARAMS.near); k++) keep[k] = 1;
    }
  }
  return pts.filter((_, i) => keep[i]);
}

function summarizeShift(e: Ex, A: Pt[], B: Pt[], delta: number, se: number, W: W[]): ShiftSummary {
  const last = A[A.length - 1];
  const first = B[0];
  const before = median(A.slice(-3).map((p) => p.e1rm));
  const after = median(B.slice(0, 3).map((p) => p.e1rm));
  const ratio = Math.exp(delta);
  const changed = !e.free && Math.abs(delta) >= Math.max(0.12, 2.2 * se);
  return {
    templateId: e.id,
    title: e.title,
    free: e.free,
    delta,
    se,
    ratio,
    before,
    after,
    beforeDate: W[last.w].date,
    afterDate: W[first.w].date,
    lastSet: { workoutId: W[last.w].id, date: W[last.w].date, weightKg: last.weightKg, reps: last.reps, e1rm: last.e1rm },
    firstSet: { workoutId: W[first.w].id, date: W[first.w].date, weightKg: first.weightKg, reps: first.reps, e1rm: first.e1rm },
    sessions: [A.length, B.length],
    changed,
  };
}

/** Find gym moves, visits and rough-date spills across a training history. */
export function findMoves(rows: SetRow[], templates: Record<string, HevyExerciseTemplate> = {}): GymFindings {
  const { W, ex, learn } = prepare(rows, templates);
  const workouts: WorkoutSummary[] = W.map((w) => ({ id: w.id, date: w.date, startTime: w.startTime, title: w.title, gymKey: w.key }));
  if (W.length < 2) return { mixed: false, mixedStreams: [], workouts, stretches: [], moves: [], visits: [], gyms: W.length ? 1 : 0 };

  const fast = (learn - MOVE_PARAMS.learn[0]) / (MOVE_PARAMS.learn[1] - MOVE_PARAMS.learn[0]);
  const streams = new Map<string, number[]>();
  W.forEach((w, i) => {
    const l = streams.get(w.key);
    if (l) l.push(i);
    else streams.set(w.key, [i]);
  });
  const trend = MOVE_PARAMS.trend + MOVE_PARAMS.trendFast * (learn - MOVE_PARAMS.learn[0]);
  const proposedByStream = new Map<string, number>();
  const mixedSet = new Set<string>();

  interface Seg {
    idx: number[];
    from: number;
    to: number;
    key: string;
    score: number;
    id: number;
    breaks: number[];
  }
  const segs: Seg[] = [];
  const at = new Int32Array(W.length);

  /** Compare two neighbouring stretches inside the same stream. */
  const neighbours = (a: Seg, b: Seg): { score: number; blind: boolean; shifts: ShiftSummary[] } => {
    const { idx } = a;
    for (let i = a.from; i < a.to; i++) at[idx[i]] = 1;
    for (let i = b.from; i < b.to; i++) at[idx[i]] = 2;
    const list: ShiftInput[] = [];
    const shifts: ShiftSummary[] = [];
    for (const e of ex) {
      const A = e.pts.filter((p) => at[p.w] === 1);
      const B = e.pts.filter((p) => at[p.w] === 2);
      if (!A.length || !B.length) continue;
      const x = A.slice(-MOVE_PARAMS.near);
      const y = B.slice(0, MOVE_PARAMS.near);
      const all = [...x, ...y];
      const f = fit(
        all.map((p) => p.y),
        all.map((p) => p.t),
        all.map((_, i) => (i < x.length ? 0 : 1)),
        2,
        e.v,
        learn,
        trend,
        A.length - x.length,
      );
      if (!f) continue;
      const few = Math.min(A.length, B.length);
      const odd = (e.pts[0].w === A[0].w && few === A.length ? MOVE_PARAMS.oddFirst / MOVE_PARAMS.odd : 1) * MOVE_PARAMS.odd ** few;
      const v = f.cov[1][1] + (MOVE_PARAMS.reps * Math.log(median(y.map((p) => p.reps)) / median(x.map((p) => p.reps)))) ** 2;
      list.push({ region: e.region, free: e.free, d: f.m[1], v, alone: Math.min(0.5, MOVE_PARAMS.eps + odd) });
      shifts.push(summarizeShift(e, A, B, f.m[1], Math.sqrt(Math.max(1e-6, v)), W));
    }
    for (let i = a.from; i < b.to; i++) at[idx[i]] = 0;
    const cut = W[idx[b.from]].t;
    const gap = cut - W[idx[b.from - 1]].t;
    const ev = evidence(list, gap, MOVE_PARAMS.bodyWide + MOVE_PARAMS.bodyYoung * fast * Math.exp(-(cut - W[0].t) / MOVE_PARAMS.youngDays));
    return { score: ev - hazard(gap), blind: ev === 0, shifts };
  };

  // 1. Cut each stream, then join neighbours until every remaining cut is clear.
  for (const [key, idx] of streams) {
    const cuts = propose(W, ex, idx, learn);
    proposedByStream.set(key, cuts.length);
    const streamMixed = cuts.length > 24 || (cuts.length >= 6 && median(cuts.slice(1).map((c, i) => c - cuts[i])) <= 3);
    if (streamMixed) mixedSet.add(key);
    const b = [0, ...(streamMixed ? [] : cuts), idx.length];
    const mine: Seg[] = b.slice(1).map((to, i) => ({ idx, from: b[i], to, key, score: Infinity, id: 0, breaks: [] }));
    const link: Array<{ score: number; blind: boolean }> = [];
    for (let i = 1; i < mine.length; i++) link[i] = neighbours(mine[i - 1], mine[i]);
    for (;;) {
      let k = -1;
      let low = Infinity;
      for (let i = 1; i < mine.length; i++) {
        const s = link[i].blind ? MOVE_PARAMS.sure - 1e-6 : link[i].score;
        if (s < MOVE_PARAMS.sure && s < low) {
          low = s;
          k = i;
        }
      }
      if (k < 0) break;
      mine[k - 1].breaks.push(mine[k].from, ...mine[k].breaks);
      mine[k - 1].to = mine[k].to;
      mine.splice(k, 1);
      link.splice(k, 1);
      if (k - 1 > 0) link[k - 1] = neighbours(mine[k - 2], mine[k - 1]);
      if (k < mine.length) link[k] = neighbours(mine[k - 1], mine[k]);
    }
    for (let i = 1; i < mine.length; i++) mine[i].score = link[i].score;
    segs.push(...mine);
  }

  // 2. Pin each surviving cut to its best workout boundary.
  const pins = new Map<Seg, { window: [string, string]; windowWorkouts: BoundaryOption[]; sharp: number }>();
  const cost = (idx: number[], a: number, b: number) => {
    const l = new Levels(ex.length, learn);
    let c = 0;
    for (let i = a; i < b; i++) for (const [j, x] of W[idx[i]].m) c += l.add(j, ex[j].pts[x].y, W[idx[i]].t, ex[j].v);
    return c;
  };
  for (let s = 1; s < segs.length; s++) {
    const a = segs[s - 1];
    const b = segs[s];
    const { idx } = b;
    if (a.idx !== idx) continue;
    const lo = Math.max(a.from + 1, b.from - 8);
    const hi = Math.min(b.to - 1, b.from + 8);
    const A = Math.max(a.from, b.from - 45);
    const B = Math.min(b.to, b.from + 45);
    const c: Array<[number, number]> = [];
    for (let i = lo; i <= hi; i++) c.push([i, cost(idx, A, i) + cost(idx, i, B) + hazard(W[idx[i]].t - W[idx[i - 1]].t)]);
    const top = Math.min(...c.map((x) => x[1]));
    const pr = c.map(([i, x]) => [i, Math.exp(top - x)] as [number, number]).sort((x, y) => y[1] - x[1]);
    const tot = pr.reduce((q, x) => q + x[1], 0);
    let acc = 0;
    const set: Array<[number, number]> = [];
    for (const [i, q] of pr) {
      set.push([i, q / tot]);
      acc += q / tot;
      if (acc > 0.9) break;
    }
    a.to = pr[0][0];
    b.from = pr[0][0];
    const byPos = [...set].sort((x, y) => x[0] - y[0]);
    pins.set(b, {
      window: [W[idx[byPos[0][0]]].date, W[idx[byPos[byPos.length - 1][0]]].date],
      windowWorkouts: byPos.map(([i, share]) => ({ index: idx[i], workoutId: W[idx[i]].id, date: W[idx[i]].date, share })),
      sharp: pr[0][1] / tot,
    });
  }

  // 3. Scan inside each settled stretch for short visits elsewhere or 1-2 recent workouts at a new gym.
  const same = new Map<Seg, Seg>();
  for (const seg of [...segs]) {
    if (mixedSet.has(seg.key)) continue;
    const { idx } = seg;
    const hits: Array<[number, number[]]> = [];
    const breaks = [seg.from, ...seg.breaks.filter((b) => b > seg.from && b < seg.to), seg.to];
    const windows: Array<{ from: number; to: number; lo: number; hi: number }> = [];
    for (let k = 1; k + 2 < breaks.length; k++) {
      if (breaks[k + 1] - breaks[k] <= MOVE_PARAMS.tripMax) {
        windows.push({ from: breaks[k], to: breaks[k + 1], lo: breaks[k - 1], hi: breaks[k + 2] });
      }
    }
    let l = new Levels(ex.length, learn);
    for (let i = seg.from; i < seg.to; i++) {
      if (breaks.includes(i)) l = new Levels(ex.length, learn);
      const far: number[] = [];
      for (const [j, x] of W[idx[i]].m) {
        l.add(j, ex[j].pts[x].y, W[idx[i]].t, ex[j].v);
        if (l.z > 14) far.push(j);
      }
      if (far.length && i > seg.from) hits.push([i, far]);
    }
    const wide = hits.filter((h) => h[1].length > 1).length;
    if (wide > 12 && wide > 0.3 * (seg.to - seg.from)) {
      mixedSet.add(seg.key);
      continue;
    }
    const found: Array<{ from: number; to: number; score: number }> = [];
    for (let x = 0; x < hits.length; x++) {
      const which = new Set<number>();
      const k = breaks.findIndex((b) => b > hits[x][0]);
      for (let y = x; y < hits.length && hits[y][0] - hits[x][0] < MOVE_PARAMS.tripMax && hits[y][0] < breaks[k]; y++) {
        for (const j of hits[y][1]) which.add(j);
        if (which.size > 1 && hits[x][0] > breaks[k - 1]) {
          windows.push({ from: hits[x][0], to: hits[y][0] + 1, lo: breaks[k - 1], hi: breaks[k] });
        }
      }
    }
    for (const w of windows) {
      const { from, to } = w;
      const atStreamEnd = to === seg.to;
      // Only treat the tail as a recent move when it sits at the true end of the user's history.
      if (atStreamEnd && (seg.to !== idx.length || idx[to - 1] !== W.length - 1)) continue;
      const end = atStreamEnd;
      const list: ShiftInput[] = [];
      const back: ShiftInput[] = [];
      for (const e of ex) {
        let a = -1;
        let b = -1;
        e.pts.forEach((p, i) => {
          if (p.w >= idx[from] && p.w <= idx[to - 1] && W[p.w].key === seg.key) {
            if (a < 0) a = i;
            b = i;
          }
        });
        if (a < 0) continue;
        const lo = idx[w.lo];
        const hi = idx[w.hi - 1];
        const pts = e.pts
          .slice(Math.max(0, a - MOVE_PARAMS.near / 2), b + 1 + MOVE_PARAMS.near / 2)
          .filter((p) => p.w >= lo && p.w <= hi && W[p.w].key === seg.key);
        const part = (p: Pt) => (p.w < idx[from] ? 0 : p.w <= idx[to - 1] ? 1 : 2);
        const n = [0, 0, 0];
        for (const p of pts) n[part(p)]++;
        const parts = [0, 1, 2].filter((x) => n[x]);
        const one = parts.indexOf(1);
        const two = parts.indexOf(2);
        const f =
          parts.length > 1
            ? fit(
                pts.map((p) => p.y),
                pts.map((p) => p.t),
                pts.map((p) => parts.indexOf(part(p))),
                parts.length,
                e.v,
                learn,
                trend,
                Math.max(0, a - MOVE_PARAMS.near / 2),
              )
            : null;
        if (!f) continue;
        const s = { region: e.region, free: e.free, alone: Math.min(0.5, (end ? MOVE_PARAMS.eps : MOVE_PARAMS.eps ** 2) + MOVE_PARAMS.odd ** n[1]) };
        if (n[0]) list.push({ ...s, d: f.m[one], v: f.cov[one][one] });
        if (n[2]) back.push({ ...s, d: f.m[one] - f.m[two], v: f.cov[one][one] + f.cov[two][two] - 2 * f.cov[one][two] });
      }
      const gap = W[idx[from]].t - W[idx[from - 1]].t;
      const score = Math.min(evidence(list, gap), end ? Infinity : evidence(back, gap)) - (end ? hazard(gap) : -Math.log(MOVE_PARAMS.trip));
      if (score >= MOVE_PARAMS.sure) found.push({ from, to, score });
    }
    found.sort((a, b) => b.score - a.score);
    const kept: typeof found = [];
    for (const f of found) if (kept.every((k) => f.from > k.to || f.to < k.from)) kept.push(f);
    kept.sort((a, b) => a.from - b.from);
    let last = seg;
    for (const f of kept) {
      const day = W[idx[f.from]].date;
      const stay: Seg = { idx, from: f.from, to: f.to, key: seg.key, score: f.score, id: 0, breaks: [] };
      pins.set(stay, {
        window: [day, day],
        windowWorkouts: [{ index: idx[f.from], workoutId: W[idx[f.from]].id, date: day, share: 1 }],
        sharp: 1,
      });
      const pos = segs.indexOf(last) + 1;
      if (f.to < last.to) {
        const rest: Seg = { idx, from: f.to, to: last.to, key: seg.key, score: f.score, id: 0, breaks: [] };
        const backDay = W[idx[f.to]].date;
        pins.set(rest, {
          window: [backDay, backDay],
          windowWorkouts: [{ index: idx[f.to], workoutId: W[idx[f.to]].id, date: backDay, share: 1 }],
          sharp: 1,
        });
        same.set(rest, seg);
        segs.splice(pos, 0, stay, rest);
        last.to = f.from;
        last = rest;
      } else {
        segs.splice(pos, 0, stay);
        last.to = f.from;
      }
    }
  }

  // 4. Stretches apart: recognise returns (A -> B -> A) and rough-date boundary spills across streams.
  segs.forEach((s, i) => (s.id = i));
  for (const [a, b] of same) a.id = b.id;
  const anchor = new Map<number, string>();
  for (const [key] of streams) {
    if (key === NO_GYM_KEY) continue;
    const m = segs.filter((s) => s.key === key).reduce((a, b) => (b.to - b.from > a.to - a.from ? b : a));
    anchor.set(m.id, key);
  }
  const label = new Int32Array(W.length);
  const relabel = () => {
    for (const s of segs) for (let i = s.from; i < s.to; i++) label[s.idx[i]] = s.id;
  };
  relabel();

  for (; segs.length > 1;) {
    const ids = [...new Set(segs.map((s) => s.id))];
    if (ids.length < 2 || (ids.length === 2 && streams.size === 1 && segs.length === 2)) break;
    const near = new Set<string>();
    for (let s = 1; s < segs.length; s++) if (segs[s].idx === segs[s - 1].idx) near.add(pair(segs[s].id, segs[s - 1].id));
    // Two stretches from DIFFERENT user-assigned streams that touch in calendar time (rough user boundary).
    const crossTouch = new Map<string, number>();
    for (let i = 1; i < W.length; i++) {
      const a = label[i - 1];
      const b = label[i];
      const k = pair(a, b);
      if (a !== b && W[i - 1].key !== W[i].key && !near.has(k)) {
        const dt = W[i].t - W[i - 1].t;
        const prev = crossTouch.get(k);
        if (prev === undefined || dt < prev) crossTouch.set(k, dt);
      }
    }
    const open: Array<[number, number]> = [];
    ids.forEach((a, x) =>
      ids.slice(x + 1).forEach((b) => {
        if (!near.has(pair(a, b)) && !(anchor.has(a) && anchor.has(b))) open.push([a, b]);
      }),
    );
    if (!open.length) break;
    const fits = ex.map((e) => {
      const here = ids.filter((id) => e.pts.some((p) => label[p.w] === id));
      if (here.length < 2) return null;
      const pts = around(e.pts, label);
      const f = fit(
        pts.map((p) => p.y),
        pts.map((p) => p.t),
        pts.map((p) => here.indexOf(label[p.w])),
        here.length,
        e.v,
        learn,
        trend,
      );
      const reps = here.map((id) => median(e.pts.filter((p) => label[p.w] === id).map((p) => p.reps)));
      const count = here.map((id) => e.pts.filter((p) => label[p.w] === id).length);
      return f && { e, here, f, reps, count };
    });
    let gap = 0;
    for (let i = 1; i < W.length; i++) if (label[i] !== label[i - 1]) gap = Math.max(gap, W[i].t - W[i - 1].t);
    let bestScore = Infinity;
    let join: [number, number] | null = null;
    for (const [a, b] of open) {
      const list: ShiftInput[] = [];
      for (const z of fits) {
        if (!z) continue;
        const i = z.here.indexOf(a);
        const j = z.here.indexOf(b);
        if (i < 0 || j < 0) continue;
        list.push({
          region: z.e.region,
          free: z.e.free,
          d: z.f.m[j] - z.f.m[i],
          v: z.f.cov[i][i] + z.f.cov[j][j] - 2 * z.f.cov[i][j] + (MOVE_PARAMS.reps * Math.log(z.reps[j] / z.reps[i])) ** 2,
          alone: Math.min(0.5, MOVE_PARAMS.eps + MOVE_PARAMS.odd ** Math.min(z.count[i], z.count[j])),
        });
      }
      const touchGap = crossTouch.get(pair(a, b));
      const boundary = touchGap !== undefined && (anchor.has(a) || anchor.has(b));
      const spillId = anchor.has(a) ? b : a;
      const spillWorkouts = segs.filter((s) => s.id === spillId).reduce((acc, s) => acc + (s.to - s.from), 0);
      const ev = evidence(list, boundary ? touchGap : gap);
      if (ev === 0) continue;
      // Adjacent cross-stream spill (rough date typed by the user): for 1-2 workouts require positive similarity (ev < 0)
      // so a brief distinct gym right next to a boundary is not absorbed on lack of evidence.
      const score = boundary
        ? spillWorkouts <= 2
          ? ev
          : ev - hazard(touchGap) - MOVE_PARAMS.sure
        : ev + Math.log((1 - MOVE_PARAMS.same) / MOVE_PARAMS.same) + MOVE_PARAMS.alike;
      if (score < 0 && score < bestScore) {
        bestScore = score;
        join = [a, b];
      }
    }
    if (!join) break;
    const [keep, drop] = anchor.has(join[1]) ? [join[1], join[0]] : join;
    for (const s of segs) if (s.id === drop) s.id = keep;
    relabel();
  }

  // 5. Per-stream residual sanity check: if many sessions in one stream still land far from the fit, that stream alternates too fast for dates.
  for (const [key] of streams) {
    if (mixedSet.has(key) || (proposedByStream.get(key) ?? 0) === 0) continue;
    let far = 0;
    let all = 0;
    for (const e of ex) {
      if (e.free) continue;
      const minePts = e.pts.filter((p) => W[p.w].key === key);
      if (minePts.length < 4) continue;
      const here = [...new Set(minePts.map((p) => label[p.w]))];
      const f = fit(
        minePts.map((p) => p.y),
        minePts.map((p) => p.t),
        minePts.map((p) => here.indexOf(label[p.w])),
        here.length,
        e.v,
        learn,
        trend,
      );
      if (f) {
        far += f.far;
        all += minePts.length;
      }
    }
    if (all >= 20 && far / all > MOVE_PARAMS.unfit) mixedSet.add(key);
  }

  const names = new Map<number, number>();
  const stretches: Stretch[] = [];
  const moves: MoveFinding[] = [];
  const visits: VisitFinding[] = [];

  for (const [key, idx] of streams) {
    let mine = segs.filter((s) => s.idx === idx);
    if (mixedSet.has(key)) mine = [{ ...mine[0], from: 0, to: idx.length }];
    for (const s of mine) {
      if (!names.has(s.id)) names.set(s.id, names.size);
      stretches.push({ from: idx[s.from], to: idx[s.to - 1], gym: names.get(s.id)!, given: key, looks: anchor.get(s.id) ?? null });
    }
    for (let i = 1; i < mine.length; i++) {
      const a = mine[i - 1];
      const b = mine[i];
      const c = mine[i + 1];
      const { shifts } = neighbours(a, b);
      if (c && c.id === a.id && b.to - b.from <= MOVE_PARAMS.tripMax && W[idx[b.to - 1]].t - W[idx[b.from]].t <= MOVE_PARAMS.tripDays) {
        const workoutIds: string[] = [];
        for (let k = b.from; k < b.to; k++) workoutIds.push(W[idx[k]].id);
        visits.push({
          from: idx[b.from],
          to: idx[b.to - 1],
          workoutIds,
          dates: [W[idx[b.from]].date, W[idx[b.to - 1]].date],
          eve: W[idx[b.from - 1]].date,
          score: Math.min(b.score, c.score),
          at: names.get(a.id)!,
          gym: names.get(b.id)!,
          given: key,
          looks: anchor.get(b.id) ?? null,
          shifts,
        });
        i++; // both ends of a visit are one finding
        continue;
      }
      const pin = pins.get(b)!;
      moves.push({
        index: idx[b.from],
        workoutId: W[idx[b.from]].id,
        date: W[idx[b.from]].date,
        eve: W[idx[b.from - 1]].date,
        ...pin,
        score: b.score,
        kind: i + 1 === mine.length && b.to - b.from <= 2 && idx[b.to - 1] === W.length - 1 ? 'recent' : 'move',
        from: names.get(a.id)!,
        to: names.get(b.id)!,
        back: mine.slice(0, i - 1).some((s) => s.id === b.id),
        given: key,
        looksAfter: anchor.get(b.id) ?? null,
        looksBefore: anchor.get(a.id) ?? null,
        beforeRange: [idx[a.from], idx[a.to - 1]],
        afterRange: [idx[b.from], idx[b.to - 1]],
        shifts,
      });
    }
  }
  const mixedStreams = [...mixedSet];
  return { mixed: mixedStreams.length > 0, mixedStreams, workouts, stretches, moves, visits, gyms: names.size };
}
