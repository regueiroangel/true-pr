import { describe, expect, it } from 'vitest';
import { effectiveKg, equipmentInfo, isValidFactor } from '../src/lib/effective';

describe('effective load', () => {
  const config = { equipment: [{ gymId: 'g1', templateId: 'T', machine: 'Cable 2:1', factor: 0.5 }] };
  it('multiplies logged weight by the factor', () => {
    expect(effectiveKg(30, 0.5)).toBe(15);
    expect(effectiveKg(30, 1)).toBe(30);
  });
  it('defaults to factor 1.0, uncalibrated, when no entry exists', () => {
    expect(equipmentInfo(config, 'g2', 'T')).toEqual({ factor: 1, calibrated: false, machine: null, notes: null, estimated: false });
  });
  it('returns the entry when present', () => {
    expect(equipmentInfo(config, 'g1', 'T')).toMatchObject({ factor: 0.5, calibrated: true, machine: 'Cable 2:1' });
  });
  it('falls back to 1.0 for a broken factor but stays calibrated', () => {
    const bad = { equipment: [{ gymId: 'g1', templateId: 'T', machine: '', factor: Number.NaN }] };
    expect(equipmentInfo(bad, 'g1', 'T')).toMatchObject({ factor: 1, calibrated: true });
  });
  it('validates factors', () => {
    expect(isValidFactor(0.5)).toBe(true);
    expect(isValidFactor(0)).toBe(false);
    expect(isValidFactor(-1)).toBe(false);
    expect(isValidFactor(Number.POSITIVE_INFINITY)).toBe(false);
  });
});
