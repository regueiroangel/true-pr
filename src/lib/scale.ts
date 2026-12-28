import { equipmentInfo } from './effective';
import type { Config, EquipmentEntry } from './types';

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
