import { median } from './stats';
import { equipmentInfo } from './effective';
import type { Config, EquipmentEntry } from './types';

/**
 * How two gyms' machines compare, read from the user's own sessions around a move. Strength changes slowly,
 * so the last sessions at one gym and the first at the other are the same person lifting the same effort:
 * the ratio between them is the difference between the machines. It is an estimate and is always shown as one.
 */
export interface ScaleEstimate {
  /** Kilograms at the reference gym for one kilogram at the other gym. */
  ratio: number;
  /** The ratio if the sessions used had been the least and the most favourable ones. */
  low: number;
  high: number;
  /** Sessions used on each side, and the days between them. */
  otherSessions: number;
  refSessions: number;
  gapDays: number;
}

interface Point {
  date: string;
  gymKey: string;
  e1rm: number;
}

const SIDE = 3;

/** `series` is one exercise, oldest first. Null when there is no move between the two gyms with enough sessions close to it. */
export function estimateScale(series: Point[], other: string, ref: string, maxGapDays = 60): ScaleEstimate | null {
  const runs: Point[][] = [];
  for (const p of series) {
    if (p.gymKey !== other && p.gymKey !== ref) continue;
    const last = runs[runs.length - 1];
    if (last && last[0].gymKey === p.gymKey) last.push(p);
    else runs.push([p]);
  }
  // The latest move counts: machines get replaced.
  for (let i = runs.length - 1; i > 0; i--) {
    const before = runs[i - 1].slice(-SIDE);
    const after = runs[i].slice(0, SIDE);
    if (before.length < 2 || after.length < 2) continue;
    const gapDays = Math.round((Date.parse(after[0].date) - Date.parse(before[before.length - 1].date)) / 86_400_000);
    if (gapDays > maxGapDays) continue;
    const [o, r] = (before[0].gymKey === other ? [before, after] : [after, before]).map((s) => s.map((p) => p.e1rm));
    if (Math.min(...o, ...r) <= 0) continue;
    return {
      ratio: median(r) / median(o),
      low: Math.min(...r) / Math.max(...o),
      high: Math.max(...r) / Math.min(...o),
      otherSessions: o.length,
      refSessions: r.length,
      gapDays,
    };
  }
  return null;
}

/**
 * Save estimates as load factors. A factor the user typed is never replaced: when the reference gym has none,
 * it is the one that gets an estimate. Machine names and notes stay.
 */
export function applyScale(c: Config, templateId: string, ref: string, ratios: Array<{ gymId: string; ratio: number }>): Config {
  const info = (gymId: string) => equipmentInfo(c, gymId, templateId);
  const isTyped = (gymId: string) => info(gymId).calibrated && !info(gymId).estimated;
  const entry = (gymId: string, factor: number, estimated: boolean): EquipmentEntry => {
    const old = c.equipment.find((e) => e.gymId === gymId && e.templateId === templateId);
    return { ...old, gymId, templateId, machine: old?.machine ?? '', factor: Number(factor.toPrecision(4)), estimated: estimated || undefined };
  };
  const next: EquipmentEntry[] = [];
  let base = info(ref).factor;
  if (!info(ref).calibrated) {
    const anchor = ratios.find((r) => isTyped(r.gymId));
    if (anchor) base = info(anchor.gymId).factor / anchor.ratio;
    next.push(entry(ref, base, anchor != null));
  }
  for (const r of ratios) if (!isTyped(r.gymId)) next.push(entry(r.gymId, base * r.ratio, true));
  const changed = new Set(next.map((e) => e.gymId));
  return { ...c, equipment: [...c.equipment.filter((e) => e.templateId !== templateId || !changed.has(e.gymId)), ...next] };
}
