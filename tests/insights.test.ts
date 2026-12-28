import { describe, expect, it } from 'vitest';
import { openSuggestions, suggestEquipmentChanges } from '../src/lib/insights';
import { splitAt } from '../src/lib/setup';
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

  const move = (up: boolean) => {
    const [a, b] = up ? [10, 30] : [30, 10];
    return ['01', '08', '15', '22', '29'].map((d, i) =>
      workout(d, `2026-01-${d}T10:00:00Z`, [[TBAR, 'T', [set(i < 3 ? a : b, 10)]], [CURL, 'C', [set(i < 3 ? a : b, 10)]], [BENCH, 'Bench Press (Barbell)', [set(80 + i, 5)]]]),
    );
  };
  it('finds a move to machines that show more, too', () => {
    expect(suggestEquipmentChanges(flattenSets(move(true), emptyConfig(), 'UTC')).map((s) => s.date)).toEqual(['2026-01-22']);
  });
  it('adds the free weights that held as a check', () => {
    expect(suggestEquipmentChanges(flattenSets(move(false), emptyConfig(), 'UTC'))[0].steady.map((e) => e.templateId)).toEqual([BENCH]);
  });
  it('free weights falling are not evidence of other machines', () => {
    const ws = ['01', '08', '15', '22'].map((d, i) => workout(d, `2026-01-${d}T10:00:00Z`, [['A', 'Squat (Barbell)', [set(i < 2 ? 100 : 50, 5)]], ['B', 'Curl (Dumbbell)', [set(i < 2 ? 20 : 10, 5)]]]));
    expect(suggestEquipmentChanges(flattenSets(ws, emptyConfig(), 'UTC'))).toEqual([]);
  });
  it('a suggestion stays open until a range or a no answers it', () => {
    const all = suggestEquipmentChanges(flattenSets(move(false), emptyConfig(), 'UTC'));
    expect(openSuggestions(all, emptyConfig())).toHaveLength(1);
    expect(openSuggestions(all, { ...emptyConfig(), ignored: ['2026-01-22'] })).toEqual([]);
    expect(openSuggestions(all, splitAt(emptyConfig(), '2026-01-20', 'A', 'B'))).toEqual([]);
    expect(openSuggestions(all, splitAt(emptyConfig(), '2025-06-01', 'A', 'B'))).toHaveLength(1);
  });
});
