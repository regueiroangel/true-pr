import { describe, expect, it } from 'vitest';
import { estimate1RM, HEVY_REP_PERCENT, repPercent } from '../src/lib/e1rm';

describe('estimate1RM (Hevy rep table)', () => {
  it('matches the help-centre example: 75 kg x 10 = 100 kg', () => {
    expect(estimate1RM(75, 10)).toBeCloseTo(100, 10);
  });
  it('1 rep equals the weight', () => {
    expect(estimate1RM(140, 1)).toBe(140);
  });
  it('uses 50% at 30 reps and above (20x30 and 20x35 both 40 kg)', () => {
    expect(estimate1RM(20, 30)).toBeCloseTo(40);
    expect(estimate1RM(20, 35)).toBeCloseTo(40);
  });
  it('divides by 0.89 for 5 reps', () => {
    expect(estimate1RM(89, 5)).toBeCloseTo(100);
  });
  it('covers every rep count 1..30 with a decreasing percentage', () => {
    for (let r = 1; r <= 30; r++) expect(HEVY_REP_PERCENT[r]).toBeGreaterThan(0);
    for (let r = 2; r <= 30; r++) expect(HEVY_REP_PERCENT[r]).toBeLessThan(HEVY_REP_PERCENT[r - 1]);
  });
  it('returns null for missing or invalid input', () => {
    expect(estimate1RM(null, 5)).toBeNull();
    expect(estimate1RM(100, null)).toBeNull();
    expect(estimate1RM(0, 5)).toBeNull();
    expect(estimate1RM(-10, 5)).toBeNull();
    expect(estimate1RM(100, 0)).toBeNull();
    expect(repPercent(Number.NaN)).toBeNull();
  });
});
