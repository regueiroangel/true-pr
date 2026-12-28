import { describe, expect, it } from 'vitest';
import { loadKind } from '../src/lib/load';
import { comparable, flattenSets, recordsIn, sessionSeries, summarizeExercises } from '../src/lib/records';
import { splitAt } from '../src/lib/setup';
import { emptyConfig } from '../src/lib/types';
import { set, workout } from './fixtures/synthetic';

const T = {
  B: { id: 'B', title: 'Bench Press (Barbell)', type: 'weight_reps', equipment: 'barbell' },
  M: { id: 'M', title: 'Chest Press (Machine)', type: 'weight_reps', equipment: 'machine' },
  A: { id: 'A', title: 'Pull Up (Assisted)', type: 'bodyweight_assisted_reps', equipment: 'machine' },
  W: { id: 'W', title: 'Pull Up (Weighted)', type: 'bodyweight_reps', equipment: 'other' },
};
const ws = [
  workout('1', '2026-01-01T10:00:00Z', [['B', '', [set(80, 5)]], ['M', '', [set(60, 8)]], ['A', '', [set(40, 8)]], ['W', '', [set(20, 5)]]]),
  workout('2', '2026-02-02T10:00:00Z', [['B', '', [set(75, 5)]], ['M', '', [set(30, 8)]], ['A', '', [set(20, 8)]], ['W', '', [set(22.5, 3)]]]),
  workout('3', '2026-02-09T10:00:00Z', [['B', '', [set(77.5, 5)]], ['M', '', [set(32.5, 8)]]]),
];
const c = splitAt(emptyConfig(), '2026-02-01', 'Old', 'New');
const rows = flattenSets(ws, c, 'UTC', T);
const byId = Object.fromEntries(summarizeExercises(rows, c, T).map((s) => [s.templateId, s]));

describe('what a logged weight means', () => {
  it('reads it from the exercise type and equipment', () => {
    expect([T.B, T.M, T.A, T.W].map((t) => loadKind(t))).toEqual(['free', 'machine', 'assisted', 'added']);
    expect(loadKind({ title: 'Squat (Smith Machine)', type: 'weight_reps', equipment: 'barbell' })).toBe('machine');
  });
  it('falls back to the title when Hevy gave no exercise details', () => {
    expect(loadKind(undefined, 'Curl (Dumbbell)')).toBe('free');
    expect(loadKind(undefined, 'Pull Up (Assisted)')).toBe('assisted');
    expect(loadKind(undefined, 'My lift')).toBe('machine');
  });
  it('leaves assisted exercises out: there, more weight is easier', () => {
    expect(byId.A).toBeUndefined();
  });
  it('gives added weight no estimated 1RM', () => {
    expect(byId.W.overall.bestWeight?.value).toBe(22.5);
    expect(byId.W.overall.bestE1rm).toBeNull();
    expect(sessionSeries(rows, 'W').map((p) => p.e1rm)).toEqual([20, 22.5]);
  });
  it('compares free weights as logged, and machines not at all until described', () => {
    expect(comparable(byId.B.byGym[0], byId.B.byGym[1], byId.B.anywhere)).toBe('logged');
    expect(comparable(byId.M.byGym[0], byId.M.byGym[1], byId.M.anywhere)).toBe('no');
  });
  it('a free-weight set must beat every gym, a machine set only its own', () => {
    expect(recordsIn(rows, '3').records.map((r) => [r.templateId, r.anywhere])).toEqual([['M', false]]);
  });
  it('describing a machine for a free-weight exercise makes it count per gym', () => {
    const d = { ...c, equipment: [{ gymId: c.gyms[1].id, templateId: 'B', machine: 'Short bar', factor: 1 }] };
    expect(recordsIn(flattenSets(ws, d, 'UTC', T), '3').records.map((r) => r.templateId)).toEqual(['B', 'M']);
  });
});
