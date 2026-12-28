import { repPercent } from './e1rm';
import { computeRecords, type RecordSet, type SetRow } from './records';

/** A set that would be a record. */
export interface Target {
  weightKg: number;
  /** Fewest repetitions that beat the best estimated 1RM. */
  reps: number;
  /** Also a new best weight. */
  heavier: boolean;
}

export interface Goal {
  best: RecordSet;
  /** Working sets of the latest session that counts. */
  last: SetRow[];
  targets: Target[];
}

const EPS = 1e-9;
/** More repetitions than this say little about strength, so they are not proposed. */
const MAX_REPS = 15;

/** The smallest jump this person makes on this machine, or `fallback` when there is nothing to read it from. */
export function stepOf(weights: number[], fallback = 2.5): number {
  const s = [...new Set(weights)].sort((a, b) => a - b);
  const jumps = s.slice(1).map((w, i) => w - s[i]).filter((d) => d >= 0.5);
  return jumps.length ? Math.min(...jumps) : fallback;
}

/**
 * What to beat for one exercise. `rows` are the sets that count: those at this gym, or everywhere for free weights.
 * Weights come from what the person has already loaded there, plus the next step up.
 */
export function goalFor(rows: SetRow[], fallbackStep?: number): Goal | null {
  if (rows.length === 0) return null;
  const best = computeRecords(rows);
  const newest = rows.reduce((a, b) => (b.startTime > a.startTime ? b : a));
  const last = rows.filter((r) => r.workoutId === newest.workoutId).sort((a, b) => a.setIndex - b.setIndex);
  const weights = [...new Set(rows.map((r) => r.weightKg))].sort((a, b) => a - b);
  const work = Math.max(...last.map((r) => r.weightKg));
  const step = stepOf(weights, fallbackStep);
  const above = (w: number) => weights.find((x) => x > w + 0.25) ?? w + step; // 135 lb is not always the same number of kg
  const top = best.bestWeight!.value;

  const targets: Target[] = [];
  for (const w of [work, above(work), above(above(work))]) {
    if (targets.length === 2) break;
    const heavier = w > top + 0.25;
    if (!best.bestE1rm) {
      // Added weight has no estimated 1RM: only more weight is a record.
      if (heavier) targets.push({ weightKg: w, reps: 1, heavier });
      if (heavier) break;
      continue;
    }
    for (let r = 1; r <= MAX_REPS; r++) {
      if (w / repPercent(r)! > best.bestE1rm.value + EPS) {
        targets.push({ weightKg: w, reps: r, heavier });
        break;
      }
    }
  }
  if (targets.length === 0) targets.push({ weightKg: above(top), reps: 1, heavier: true });
  return { best, last, targets };
}

/** The routine that is probably next: of those used in the last five weeks, the one not done for longest. */
export function nextRoutine(used: Array<{ routineId: string; lastDate: string }>, today: string): string | null {
  const since = new Date(Date.parse(today) - 35 * 86_400_000).toISOString().slice(0, 10);
  const recent = used.filter((r) => r.lastDate >= since);
  return (recent.length ? recent : used.slice(0, 1)).reduce<{ routineId: string; lastDate: string } | null>((a, r) => (!a || r.lastDate < a.lastDate ? r : a), null)?.routineId ?? null;
}
