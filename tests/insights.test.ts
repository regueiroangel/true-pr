import { describe, expect, it } from 'vitest';
import { suggestEquipmentChanges } from '../src/lib/insights';
import { flattenSets } from '../src/lib/records';
import { emptyConfig } from '../src/lib/types';
import { BENCH, CURL, gymChangeWorkouts, set, TBAR, workout } from './fixtures/synthetic';

describe('suggestEquipmentChanges', () => {
  it('finds the day several lifts dropped together', () => {
    const rows = flattenSets(gymChangeWorkouts, emptyConfig(), 'UTC');
    const s = suggestEquipmentChanges(rows);
    expect(s).toHaveLength(1);
    expect(s[0].date).toBe('2026-09-08');
    expect(s[0].exercises.map((e) => e.templateId).sort()).toEqual([CURL, TBAR].sort());
  });
  it('ignores a single bad day on one lift and gradual change', () => {
    const ws = [
      workout('a', '2026-01-01T10:00:00Z', [[TBAR, 'T', [set(30, 10)]], [BENCH, 'B', [set(80, 5)]]]),
      workout('b', '2026-01-08T10:00:00Z', [[TBAR, 'T', [set(15, 10)]], [BENCH, 'B', [set(75, 5)]]]),
    ];
    expect(suggestEquipmentChanges(flattenSets(ws, emptyConfig(), 'UTC'))).toEqual([]);
  });
});
