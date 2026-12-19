import type { Config, EquipmentEntry } from './types';

export interface EquipmentInfo {
  factor: number;
  /** True when the user set a factor for this gym and exercise; false = default 1.0. */
  calibrated: boolean;
  machine: string | null;
  notes: string | null;
}

export function findEquipment(config: Pick<Config, 'equipment'>, gymId: string, templateId: string): EquipmentEntry | undefined {
  return config.equipment.find((e) => e.gymId === gymId && e.templateId === templateId);
}

export function equipmentInfo(config: Pick<Config, 'equipment'>, gymId: string, templateId: string): EquipmentInfo {
  const e = findEquipment(config, gymId, templateId);
  if (!e) return { factor: 1, calibrated: false, machine: null, notes: null };
  const factor = Number.isFinite(e.factor) && e.factor > 0 ? e.factor : 1;
  return { factor, calibrated: true, machine: e.machine || null, notes: e.notes || null };
}

/** Effective load = logged weight x factor. Raw weights are never modified. */
export function effectiveKg(weightKg: number, factor: number): number {
  return weightKg * factor;
}

export function isValidFactor(n: number): boolean {
  return Number.isFinite(n) && n > 0 && n <= 10;
}
