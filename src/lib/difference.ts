import { fitMachines, t975, type Difference } from './machine';
import { sessionSeries, type ExerciseSummary, type SessionPoint, type SetRow } from './records';

/** Above this, the 95% interval is wider than about a third up or down: too vague to convert weights with. */
const MAX_SE = 0.15;

/** How one exercise differs between two gyms. Null without two sessions at each, or when they say too little. */
export function difference(series: SessionPoint[], from: string, to: string): Difference | null {
  const d = fitMachines(series)?.between(from, to) ?? null;
  return d && d.se <= MAX_SE ? d : null;
}

export interface ExerciseDifference extends Difference {
  templateId: string;
  title: string;
}

export interface GymDifference {
  /** A typical machine: weighted geometric mean. Null without at least two machines. */
  typical: { ratio: number; low: number | null; high: number | null } | null;
  machines: ExerciseDifference[];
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

export function compareGyms(summaries: ExerciseSummary[], rows: SetRow[], from: string, to: string): GymDifference {
  const out: GymDifference = { typical: null, machines: [], checks: [], drift: null, unknown: [] };
  const byExercise = new Map<string, SetRow[]>();
  for (const r of rows) {
    const l = byExercise.get(r.templateId);
    if (l) l.push(r);
    else byExercise.set(r.templateId, [r]);
  }
  for (const s of summaries) {
    if (s.added || from === to || ![from, to].every((k) => s.byGym.some((g) => g.gymKey === k))) continue;
    const { templateId, title } = s;
    const d = difference(sessionSeries(byExercise.get(templateId) ?? [], templateId), from, to);
    if (d) (s.anywhere ? out.checks : out.machines).push({ ...d, templateId, title });
    else if (!s.anywhere) out.unknown.push({ templateId, title });
  }
  out.machines.sort((a, b) => a.ratio - b.ratio);
  out.checks.sort((a, b) => a.ratio - b.ratio);
  out.typical = pool(out.machines);
  out.drift = common(out.checks);
  return out;
}

/** Kilograms at one gym for 100 at the other. */
export const index = (ratio: number, digits = 0): string => (ratio * 100).toFixed(digits);
