import type { Config, EquipmentEntry } from './types';

export interface EquipmentInfo {
  factor: number;
  /** True when the user set a factor for this gym and exercise; false = default 1.0. */
  calibrated: boolean;
  machine: string | null;
  notes: string | null;
  /** The factor comes from the user's own sessions (lib/scale.ts), not from the machine's plate. */
  estimated: boolean;
}

export function findEquipment(config: Pick<Config, 'equipment'>, gymId: string, templateId: string): EquipmentEntry | undefined {
  return config.equipment.find((e) => e.gymId === gymId && e.templateId === templateId);
}

export function equipmentInfo(config: Pick<Config, 'equipment'>, gymId: string, templateId: string): EquipmentInfo {
  const e = findEquipment(config, gymId, templateId);
  if (!e) return { factor: 1, calibrated: false, machine: null, notes: null, estimated: false };
  const factor = Number.isFinite(e.factor) && e.factor > 0 ? e.factor : 1;
  return { factor, calibrated: true, machine: e.machine || null, notes: e.notes || null, estimated: Boolean(e.estimated) };
}

/** Effective load = logged weight x factor. Raw weights are never modified. */
export function effectiveKg(weightKg: number, factor: number): number {
  return weightKg * factor;
}

/** Limit for a factor typed by hand; it catches 05 written for 0.5. Estimates between two very different stacks can be larger. */
export const MAX_FACTOR = 10;

export function isValidFactor(n: number): boolean {
  return Number.isFinite(n) && n > 0 && n <= MAX_FACTOR;
}
