/**
 * How much two gyms' machines differ, measured from the user's own sessions.
 *
 * For one exercise, session i happens on day t_i at gym g_i with a best estimated 1RM of E_i:
 *
 *   ln E_i = s(t_i) + m(g_i) + e_i
 *
 *   s  strength, which drifts: s(t) = b·t + a random walk of variance q per day, b ~ N(0, SLOPE²)
 *   m  what the machine adds or takes away, one number per gym. This is what we want.
 *   e  noise of a session, variance v. Tails are Student's t, so a deload or a bad day weighs little.
 *
 * Working with logarithms makes m a ratio: exp(m(B) − m(A)) is the kilograms at B for one kilogram at A at equal
 * effort. All gyms are fitted at once, so A to B times B to C is exactly A to C. Every move between gyms
 * counts, and the longer the gap between two sessions the less they say about the machines.
 *
 * v and q are not known. v is estimated together with the rest; q/v is averaged over a grid by how well each value
 * explains the sessions, so the interval includes not knowing it. Derivation and checks: docs/difference-index.md.
 */
export interface MachinePoint {
  date: string; // YYYY-MM-DD
  gymKey: string;
  e1rm: number;
}

export interface Difference {
  /** Kilograms at the second gym for one kilogram at the first, at equal effort. */
  ratio: number;
  /** 95% interval of the ratio. */
  low: number;
  high: number;
  /** Standard error of ln(ratio). */
  se: number;
  fromSessions: number;
  toSessions: number;
  /** Times the person went from one gym to the other. */
  moves: number;
}

export interface MachineFit {
  /** Null when one of the gyms has fewer than two sessions. */
  between(from: string, to: string): Difference | null;
}

/** Spread of real training progress: 0.15% a day is about 4.5% a month. */
const SLOPE = 0.0015;
/** Session-to-session noise expected before seeing any data, worth NOISE_DF sessions. One repetition moves the estimate about 3%. */
const NOISE = 0.03;
const NOISE_DF = 4;
/** q/v, per day. */
const GRID = Array.from({ length: 9 }, (_, i) => 4e-3 * (0.4 / 4e-3) ** (i / 8));
const TAIL_DF = 5;
const MAX_SESSIONS = 500;
const DAY = 86_400_000;

/** 97.5% quantile of Student's t. */
export function t975(df: number): number {
  const exact = [Infinity, 12.7062, 4.3027, 3.1824, 2.7764];
  if (df < 4) {
    const lo = Math.max(1, Math.floor(df));
    return exact[lo] + (exact[lo + 1] - exact[lo]) * Math.max(0, df - lo);
  }
  const z = 1.959964;
  return z + (z ** 3 + z) / (4 * df) + (5 * z ** 5 + 16 * z ** 3 + 3 * z) / (96 * df ** 2) + (3 * z ** 7 + 19 * z ** 5 + 17 * z ** 3 - 15 * z) / (384 * df ** 3);
}

/** Inverse of a small symmetric positive matrix, and the logarithm of its determinant. */
function invert(m: number[][]): { inv: number[][]; logDet: number } | null {
  const n = m.length;
  const a = m.map((r, i) => [...r, ...r.map((_, j) => (i === j ? 1 : 0))]);
  let logDet = 0;
  for (let i = 0; i < n; i++) {
    const p = a[i][i];
    if (!(p > 1e-12)) return null;
    logDet += Math.log(p);
    for (let j = 0; j < 2 * n; j++) a[i][j] /= p;
    for (let k = 0; k < n; k++) {
      if (k === i) continue;
      const f = a[k][i];
      if (f !== 0) for (let j = 0; j < 2 * n; j++) a[k][j] -= f * a[i][j];
    }
  }
  return { inv: a.map((r) => r.slice(n)), logDet };
}

const dot = (a: number[], b: number[]) => a.reduce((s, x, i) => s + x * b[i], 0);

interface Solution {
  lambda: number;
  beta: number[];
  cov: number[][];
  v: number;
  df: number;
  /** −2 log likelihood, up to a constant. */
  score: number;
  residuals: number[];
}

/** Fits everything for one value of q/v. The random walk is integrated out through its tridiagonal precision, so the cost grows with n, not n³. */
function solve(y: number[], Z: number[][], gaps: number[], w: number[], lambda: number, fixed?: number): Solution | null {
  const n = y.length;
  const p = Z.length;
  const k = gaps.map((g) => 1 / (g * lambda));
  const diag = w.map((x, i) => x + (k[i - 1] ?? 0) + (k[i] ?? 0));
  const pivot = new Array<number>(n);
  pivot[0] = diag[0];
  for (let i = 1; i < n; i++) pivot[i] = diag[i] - k[i - 1] ** 2 / pivot[i - 1];
  /** The smooth part of a column: what the random walk would follow. */
  const smooth = (c: number[]) => {
    const x = c.map((ci, i) => ci * w[i]);
    for (let i = 1; i < n; i++) x[i] += (k[i - 1] / pivot[i - 1]) * x[i - 1];
    x[n - 1] /= pivot[n - 1];
    for (let i = n - 2; i >= 0; i--) x[i] = (x[i] + k[i] * x[i + 1]) / pivot[i];
    return x;
  };
  const rough = [y, ...Z].map((c) => {
    const s = smooth(c);
    return c.map((ci, i) => ci - s[i]);
  });
  const weighted = rough.map((r) => r.map((x, i) => x * w[i]));
  const yMy = dot(y, weighted[0]);
  const ZMy = Z.map((z) => dot(z, weighted[0]));
  const ZMZ = Z.map((a) => Z.map((_, j) => dot(a, weighted[j + 1])));

  let v = fixed ?? NOISE ** 2;
  let g: ReturnType<typeof invert> = null;
  let beta: number[] = [];
  let df = 0;
  let quad = 0;
  for (let it = 0; it < 12; it++) {
    g = invert(ZMZ.map((r, i) => r.map((x, j) => x + (i === 0 && j === 0 ? v / SLOPE ** 2 : 0))));
    if (!g) return null;
    beta = g.inv.map((r) => dot(r, ZMy));
    quad = yMy - dot(beta, ZMy);
    const rss = Math.max(0, quad - (v / SLOPE ** 2) * beta[0] ** 2);
    df = n - 1 - p + (v / SLOPE ** 2) * g.inv[0][0] + NOISE_DF;
    if (fixed != null) break;
    const next = (rss + NOISE_DF * NOISE ** 2) / df;
    const done = Math.abs(next / v - 1) < 1e-6;
    v = next;
    if (done) break;
  }
  const score = (n - 1 - p + NOISE_DF) * Math.log(v) + (n - 1) * Math.log(lambda) + pivot.reduce((s, x) => s + Math.log(x), 0) + g!.logDet + (quad + NOISE_DF * NOISE ** 2) / v;
  return { lambda, beta, cov: g!.inv.map((r) => r.map((x) => x * v)), v, df, score, residuals: y.map((_, i) => rough[0][i] - beta.reduce((s, b, j) => s + b * rough[j + 1][i], 0)) };
}

/** `points` is one exercise, one point per session, oldest first. */
export function fitMachines(points: MachinePoint[]): MachineFit | null {
  const use = points.filter((p) => p.e1rm > 0).slice(-MAX_SESSIONS);
  const count = new Map<string, number>();
  for (const p of use) count.set(p.gymKey, (count.get(p.gymKey) ?? 0) + 1);
  const gyms = [...count.keys()];
  if (gyms.length < 2 || use.length < 4) return null;

  const days = use.map((p) => Date.parse(p.date) / DAY);
  const gaps = days.slice(1).map((d, i) => Math.max(0.5, d - days[i]));
  const middle = (days[0] + days[days.length - 1]) / 2;
  const mean = use.reduce((s, p) => s + Math.log(p.e1rm), 0) / use.length;
  const y = use.map((p) => Math.log(p.e1rm) - mean);
  const Z = [days.map((d) => d - middle), ...gyms.slice(1).map((g) => use.map((p) => (p.gymKey === g ? 1 : 0)))];

  let w = use.map(() => 1);
  let all: Solution[] = [];
  for (let it = 0; it < 8; it++) {
    all = GRID.map((l) => solve(y, Z, gaps, w, l)).filter((s): s is Solution => s != null);
    if (all.length === 0) return null;
    const best = all.reduce((a, b) => (b.score < a.score ? b : a));
    const next = best.residuals.map((r) => (TAIL_DF + 1) / (TAIL_DF + r ** 2 / best.v));
    const change = Math.max(...next.map((x, i) => Math.abs(x - w[i])));
    if (change < 0.005) break;
    w = next;
  }
  // Weights taken from the data make the fit look surer than it is. For Student's t the information of a session is
  // (TAIL_DF + 1) / (TAIL_DF + 3) of what those weights say, so its noise is that much larger in the interval.
  const less = (TAIL_DF + 1) / (TAIL_DF + 3);
  const covs = all.map((s) => solve(y, Z, gaps, w, s.lambda * less, s.v / less)?.cov ?? s.cov);
  const top = Math.min(...all.map((s) => s.score));
  const mass = all.map((s) => Math.exp((top - s.score) / 2));
  const total = mass.reduce((a, b) => a + b, 0);

  return {
    between(from, to) {
      const a = count.get(from) ?? 0;
      const b = count.get(to) ?? 0;
      if (from === to || a < 2 || b < 2) return null;
      const i = gyms.indexOf(from);
      const j = gyms.indexOf(to);
      const at = (s: Solution, g: number) => (g === 0 ? 0 : s.beta[g]);
      const cov = (l: number, g: number, h: number) => (g === 0 || h === 0 ? 0 : covs[l][g][h]);
      let m = 0;
      let square = 0;
      let df = 0;
      all.forEach((s, l) => {
        const share = mass[l] / total;
        const d = at(s, j) - at(s, i);
        const variance = cov(l, i, i) + cov(l, j, j) - 2 * cov(l, i, j);
        m += share * d;
        square += share * (variance + d * d);
        df += share * s.df;
      });
      const se = Math.sqrt(Math.max(0, square - m * m));
      const half = t975(df) * se;
      const visits = use.filter((p) => p.gymKey === from || p.gymKey === to);
      return {
        ratio: Math.exp(m),
        low: Math.exp(m - half),
        high: Math.exp(m + half),
        se,
        fromSessions: a,
        toSessions: b,
        moves: visits.filter((p, x) => x > 0 && p.gymKey !== visits[x - 1].gymKey).length,
      };
    },
  };
}
