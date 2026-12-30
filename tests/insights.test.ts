import { describe, expect, it } from 'vitest';
import { openSuggestions, suggestEquipmentChanges } from '../src/lib/insights';
import { splitAt } from '../src/lib/setup';
import { flattenSets } from '../src/lib/records';
import { emptyConfig } from '../src/lib/types';
import { BENCH, CURL, set, TBAR, workout } from './fixtures/synthetic';

const LEG = 'LEGP0001';

describe('suggestEquipmentChanges', () => {
  const move = (up: boolean) => {
    const [a, b] = up ? [10, 30] : [30, 10];
    const [la, lb] = up ? [80, 160] : [160, 80];
    return ['01', '08', '15', '22', '29'].map((d, i) =>
      workout(d, `2026-01-${d}T10:00:00Z`, [
        [TBAR, 'T Bar Row', [set(i < 3 ? a : b, 10)]],
        [CURL, 'Bicep Curl (Cable)', [set(i < 3 ? a : b, 10)]],
        [LEG, 'Leg Press (Machine)', [set(i < 3 ? la : lb, 10)]],
        [BENCH, 'Bench Press (Barbell)', [set(80 + i, 5)]],
      ]),
    );
  };

  it('finds the day several machine lifts shifted together and builds a split logbook', () => {
    const s = suggestEquipmentChanges(flattenSets(move(false), emptyConfig(), 'UTC'));
    expect(s).toHaveLength(1);
    expect(s[0].date).toBe('2026-01-22');
    expect(s[0].exercises.map((e) => e.templateId).sort()).toEqual([CURL, LEG, TBAR].sort());
    expect(s[0].logbook.columns.length).toBe(3); // top 2 machines + 1 free weight
    expect(s[0].logbook.rows.some((r) => r.date === '2026-01-22')).toBe(true);
  });

  it('ignores a single bad day on one lift and gradual change', () => {
    const ws = [
      workout('a', '2026-01-01T10:00:00Z', [[TBAR, 'T Bar Row', [set(30, 10)]], [BENCH, 'Bench Press (Barbell)', [set(80, 5)]]]),
      workout('b', '2026-01-08T10:00:00Z', [[TBAR, 'T Bar Row', [set(15, 10)]], [BENCH, 'Bench Press (Barbell)', [set(75, 5)]]]),
    ];
    expect(suggestEquipmentChanges(flattenSets(ws, emptyConfig(), 'UTC'))).toEqual([]);
  });

  it('finds a move to machines that show more, too', () => {
    expect(suggestEquipmentChanges(flattenSets(move(true), emptyConfig(), 'UTC')).map((s) => s.date)).toEqual(['2026-01-22']);
  });

  it('adds the free weights that held as a check', () => {
    expect(suggestEquipmentChanges(flattenSets(move(false), emptyConfig(), 'UTC'))[0].steady.map((e) => e.templateId)).toEqual([BENCH]);
  });

  it('free weights falling are not evidence of other machines', () => {
    const ws = ['01', '08', '15', '22'].map((d, i) =>
      workout(d, `2026-01-${d}T10:00:00Z`, [
        ['A', 'Squat (Barbell)', [set(i < 2 ? 100 : 50, 5)]],
        ['B', 'Curl (Dumbbell)', [set(i < 2 ? 20 : 10, 5)]],
      ]),
    );
    expect(suggestEquipmentChanges(flattenSets(ws, emptyConfig(), 'UTC'))).toEqual([]);
  });

  it('a suggestion stays open until a range or a nearby dismissal answers it', () => {
    const all = suggestEquipmentChanges(flattenSets(move(false), emptyConfig(), 'UTC'));
    expect(openSuggestions(all, emptyConfig())).toHaveLength(1);
    expect(openSuggestions(all, { ...emptyConfig(), ignored: ['2026-01-22'] })).toEqual([]);
    // Dismissing within 7 days still suppresses the suggestion if new data nudges the cut day.
    expect(openSuggestions(all, { ...emptyConfig(), ignored: ['2026-01-24'] })).toEqual([]);
    expect(openSuggestions(all, { ...emptyConfig(), ignored: ['2025-12-01'] })).toHaveLength(1);
    expect(openSuggestions(all, splitAt(emptyConfig(), '2026-01-20', 'A', 'B'))).toEqual([]);
    expect(openSuggestions(all, splitAt(emptyConfig(), '2025-06-01', 'A', 'B'))).toHaveLength(1);
  });
});
