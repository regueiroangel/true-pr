import { fitMachines, t975, type Difference } from './machine';
import { NO_GYM_KEY, sessionSeries, type ExerciseSummary, type SessionPoint, type SetRow } from './records';

/** Above this, the 95% interval is wider than about a third up or down: too vague to convert weights with. */
const MAX_SE = 0.15;
/** With a third gym in between, a rough index is still shown, never used to convert: its interval held in 93 to 96 of 100 simulated histories. */
const ROUGH_SE = 0.2;

/** How one exercise differs between two gyms. Null without two sessions at each, or when they say too little. */
export function difference(series: SessionPoint[], from: string, to: string): Difference | null {
  const d = fitMachines(series)?.between(from, to) ?? null;
  return d && d.se <= MAX_SE ? d : null;
}

/** A third gym with two or more sessions between leaving one gym and starting at the other. */
function bridge(series: SessionPoint[], from: string, to: string): string | null {
  let left = -1;
  for (let i = 0; i < series.length; i++) {
    const key = series[i].gymKey;
    if (key !== from && key !== to) continue;
    if (left >= 0 && series[left].gymKey !== key) {
      const count = new Map<string, number>();
      for (const p of series.slice(left + 1, i)) if (p.gymKey !== NO_GYM_KEY) count.set(p.gymKey, (count.get(p.gymKey) ?? 0) + 1);
      const best = [...count].sort((a, b) => b[1] - a[1])[0];
      if (best && best[1] >= 2) return best[0];
    }
    left = i;
  }
  return null;
}

export interface RoughDifference extends Difference {
  /** The gym in between that makes a rough index possible. Null when the index is clear. */
  via: string | null;
}

/** Like `difference`, but also gives a rough index when a gym in between links the two. */
export function roughDifference(series: SessionPoint[], from: string, to: string, fit = fitMachines(series)): RoughDifference | null {
  const d = fit?.between(from, to) ?? null;
  if (!d || d.se > ROUGH_SE) return null;
  if (d.se <= MAX_SE) return { ...d, via: null };
  const via = bridge(series, from, to);
  return via ? { ...d, via } : null;
}

export interface ExerciseDifference extends RoughDifference {
  templateId: string;
  title: string;
}

export interface GymDifference {
  /** A typical machine: weighted geometric mean. Null without at least two machines. */
  typical: { ratio: number; low: number | null; high: number | null } | null;
  machines: ExerciseDifference[];
  /** The machines whose index is not rough. */
  clear: ExerciseDifference[];
  /** Free weights, which should come out at 1: what is left over is the person changing, or chance. */
  checks: ExerciseDifference[];
  /** What the free weights say about the person, 0.94 = 6% weaker at the second gym. Null when they moved no more than chance. */
  drift: number | null;
  /** Machines used at both gyms, with too few sessions to say anything yet. */
  unknown: Array<{ templateId: string; title: string }>;
}

/**
 * The mean of several machines, allowing for each one really being different (random effects, DerSimonian-Laird), with
 * the Hartung-Knapp interval, which stays honest with few machines. With two there is no useful interval.
 */
export function pool(list: Array<Pick<Difference, 'ratio' | 'se'>>): GymDifference['typical'] {
  const k = list.length;
  if (k < 2) return null;
  const x = list.map((d) => Math.log(d.ratio));
  const v = list.map((d) => Math.max(1e-6, d.se ** 2));
  const mean = (w: number[]) => w.reduce((s, wi, i) => s + wi * x[i], 0) / w.reduce((s, wi) => s + wi, 0);
  const fixed = v.map((vi) => 1 / vi);
  const sum = fixed.reduce((a, b) => a + b, 0);
  const m0 = mean(fixed);
  const q = fixed.reduce((s, w, i) => s + w * (x[i] - m0) ** 2, 0);
  const between = Math.max(0, (q - (k - 1)) / (sum - fixed.reduce((s, w) => s + w * w, 0) / sum));
  const w = v.map((vi) => 1 / (vi + between));
  const m = mean(w);
  if (k < 3) return { ratio: Math.exp(m), low: null, high: null };
  const total = w.reduce((a, b) => a + b, 0);
  // Never narrower than the machines' own uncertainty allows.
  const se = Math.sqrt(Math.max(1, w.reduce((s, wi, i) => s + wi * (x[i] - m) ** 2, 0) / (k - 1)) / total);
  const half = t975(k - 1) * se;
  return { ratio: Math.exp(m), low: Math.exp(m - half), high: Math.exp(m + half) };
}

/** The shared change of the free weights (inverse-variance mean), if its 95% interval leaves out 1. */
function common(checks: Difference[]): number | null {
  if (checks.length === 0) return null;
  const w = checks.map((d) => 1 / Math.max(1e-6, d.se ** 2));
  const total = w.reduce((a, b) => a + b, 0);
  const m = checks.reduce((s, d, i) => s + w[i] * Math.log(d.ratio), 0) / total;
  const clear = checks.length === 1 ? checks[0].low > 1 || checks[0].high < 1 : Math.abs(m) > 1.96 / Math.sqrt(total);
  return clear ? Math.exp(m) : null;
}

export const compareGyms = (summaries: ExerciseSummary[], rows: SetRow[], from: string, to: string): GymDifference => compareEach(summaries, rows, [from], to)[0].result;

/** Each of several gyms next to `to`. An exercise is fitted once for all of them, which is nearly all the work. */
export function compareEach(summaries: ExerciseSummary[], rows: SetRow[], from: string[], to: string): Array<{ key: string; result: GymDifference }> {
  const all = from.map((key) => ({ key, result: { typical: null, machines: [], clear: [], checks: [], drift: null, unknown: [] } as GymDifference }));
  const byExercise = new Map<string, SetRow[]>();
  for (const r of rows) {
    const l = byExercise.get(r.templateId);
    if (l) l.push(r);
    else byExercise.set(r.templateId, [r]);
  }
  for (const s of summaries) {
    const at = (key: string) => s.byGym.some((g) => g.gymKey === key);
    const shared = s.added || !at(to) ? [] : all.filter(({ key }) => key !== to && at(key));
    if (shared.length === 0) continue;
    const { templateId, title } = s;
    const series = sessionSeries(byExercise.get(templateId) ?? [], templateId);
    const fit = fitMachines(series);
    for (const { key, result } of shared) {
      const d = roughDifference(series, key, to, fit);
      if (d) (s.anywhere ? result.checks : result.machines).push({ ...d, templateId, title });
      else if (!s.anywhere) result.unknown.push({ templateId, title });
    }
  }
  for (const { result } of all) {
    result.machines.sort((a, b) => a.ratio - b.ratio);
    result.checks.sort((a, b) => a.ratio - b.ratio);
    result.clear = result.machines.filter((d) => !d.via);
    result.typical = pool(result.clear);
    result.drift = common(result.checks.filter((d) => !d.via));
  }
  return all;
}

/** What a whole gym differs: a typical machine or, when only one is clear, that machine. Null when none is. */
export const gymIndex = (d: GymDifference): { ratio: number; low: number | null; high: number | null } | null => d.typical ?? d.clear[0] ?? null;

/**
 * The gym to compare with before anyone picks one: with a clear index if there is one, then with a rough one. Among
 * equals, where the person trained last, by their last session but one there, so that a single visit does not count.
 */
export function closestGym(rows: Array<Pick<SetRow, 'gymKey' | 'workoutId' | 'startTime'>>, others: Array<{ key: string; result: GymDifference }>): string | null {
  const known = (d: GymDifference) => (gymIndex(d) ? 2 : d.machines.length > 0 ? 1 : 0);
  const last = (key: string) => {
    const starts = [...new Map(rows.filter((r) => r.gymKey === key).map((r) => [r.workoutId, r.startTime])).values()].sort().reverse();
    return starts[1] ?? starts[0] ?? '';
  };
  const order = others.map(({ key, result }) => ({ key, known: known(result), last: last(key) }));
  return order.sort((a, b) => b.known - a.known || b.last.localeCompare(a.last))[0]?.key ?? null;
}

/** Kilograms at one gym for 100 at the other. */
export const index = (ratio: number, digits = 0): string => (ratio * 100).toFixed(digits);
