import { describe, expect, it } from 'vitest';
import { estimate1RM } from '../src/lib/e1rm';
import { flattenSets, recordsIn } from '../src/lib/records';
import { goalFor, nextRoutine, stepOf } from '../src/lib/targets';
import { emptyConfig } from '../src/lib/types';
import { set, workout } from './fixtures/synthetic';

const ws = [
  workout('1', '2026-01-01T10:00:00Z', [['T', 'Row', [set(10, 10), set(12.5, 8)]]]),
  workout('2', '2026-01-08T10:00:00Z', [['T', 'Row', [set(12.5, 11), set(12.5, 9)]]]),
];
const rows = flattenSets(ws, emptyConfig(), 'UTC');

describe('goalFor', () => {
  it('proposes the fewest reps that beat the record, at the last weight and the next step', () => {
    const g = goalFor(rows)!;
    expect(g.targets).toEqual([
      { weightKg: 12.5, reps: 12, heavier: false },
      { weightKg: 15, reps: 6, heavier: true },
    ]);
    expect(g.last.map((r) => r.reps)).toEqual([11, 9]);
  });
  it('every target really is a record, and one rep less is not', () => {
    const g = goalFor(rows)!;
    for (const t of g.targets) {
      const next = (reps: number) => [...ws, workout('3', '2026-01-15T10:00:00Z', [['T', 'Row', [set(t.weightKg, reps)]]])];
      expect(recordsIn(flattenSets(next(t.reps), emptyConfig(), 'UTC'), '3').records).toHaveLength(1);
      expect(estimate1RM(t.weightKg, t.reps - 1)!).toBeLessThanOrEqual(g.best.bestE1rm!.value);
    }
  });
  it('after a light day, still finds something to beat', () => {
    const light = [...ws, workout('3', '2026-01-15T10:00:00Z', [['T', 'Row', [set(5, 8)]]])];
    expect(goalFor(flattenSets(light, emptyConfig(), 'UTC'))!.targets.length).toBeGreaterThan(0);
  });
  it('has nothing to say without sets', () => {
    expect(goalFor([])).toBeNull();
  });
  it('for added weight only more weight is a record', () => {
    const T = { P: { id: 'P', title: 'Pull Up (Weighted)', type: 'bodyweight_reps' } };
    const r = flattenSets([workout('1', '2026-01-01T10:00:00Z', [['P', '', [set(20, 5)]]])], emptyConfig(), 'UTC', T);
    expect(goalFor(r)!.targets).toEqual([{ weightKg: 22.5, reps: 1, heavier: true }]);
  });
});

it('stepOf reads the smallest jump and ignores rounding noise', () => {
  expect(stepOf([10, 12.5, 15, 20])).toBe(2.5);
  expect(stepOf([61.23, 61.235])).toBe(2.5);
  expect(stepOf([20], 2.27)).toBe(2.27);
});

it('nextRoutine picks the recent routine done longest ago', () => {
  const used = [{ routineId: 'a', lastDate: '2026-12-14' }, { routineId: 'b', lastDate: '2026-12-10' }, { routineId: 'old', lastDate: '2026-03-01' }];
  expect(nextRoutine(used, '2026-12-16')).toBe('b');
  expect(nextRoutine(used, '2027-06-01')).toBe('a');
  expect(nextRoutine([], '2026-12-16')).toBeNull();
});
