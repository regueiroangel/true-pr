/**
 * Estimated one-rep max, reproducing Hevy's rep-to-percentage table.
 * Source: "Understanding Your Estimated One-Rep Max (1RM) in Hevy",
 * https://help.hevyapp.com/hc/en-us/articles/36954464726167 (updated 2026-12-10, fetched 2026-12-19).
 * e1RM = weight / percentage(reps). Above 30 reps Hevy keeps using 50%.
 */
export const HEVY_REP_PERCENT: Readonly<Record<number, number>> = Object.freeze({
  1: 1.0, 2: 0.97, 3: 0.94, 4: 0.92, 5: 0.89, 6: 0.86, 7: 0.83, 8: 0.81, 9: 0.78, 10: 0.75,
  11: 0.73, 12: 0.71, 13: 0.7, 14: 0.68, 15: 0.67, 16: 0.65, 17: 0.64, 18: 0.63, 19: 0.61, 20: 0.6,
  21: 0.59, 22: 0.58, 23: 0.57, 24: 0.56, 25: 0.55, 26: 0.54, 27: 0.53, 28: 0.52, 29: 0.51, 30: 0.5,
});

export const E1RM_FORMULA_LABEL = "Hevy's rep-to-percentage table (e1RM = weight ÷ %)";

export function repPercent(reps: number): number | null {
  if (!Number.isFinite(reps) || reps < 1) return null;
  const r = Math.floor(reps);
  if (r > 30) return 0.5;
  return HEVY_REP_PERCENT[r] ?? null;
}

/** Returns null when the set cannot produce an estimate (no weight, no reps, non-positive values). */
export function estimate1RM(weightKg: number | null | undefined, reps: number | null | undefined): number | null {
  if (weightKg == null || reps == null) return null;
  if (!(weightKg > 0)) return null;
  const p = repPercent(reps);
  if (p == null) return null;
  return weightKg / p;
}
