import { describe, expect, it } from 'vitest';
import { assignWorkout } from '../src/lib/assign';
import { suggestEquipmentChanges, suggestMerges } from '../src/lib/insights';
import { demoWorkouts, DEMO_CHANGE_DATE } from '../src/lib/demo';
import { flattenSets, recordsIn, summarizeExercises } from '../src/lib/records';
import { currentGym, keepSeparate, mergeExercise, oneGym, splitAt, trainHereNow } from '../src/lib/setup';
import { parseConfig } from '../src/lib/storage';
import { emptyConfig } from '../src/lib/types';
import { set, workout } from './fixtures/synthetic';

const gymOn = (c: ReturnType<typeof emptyConfig>, date: string) => {
  const a = assignWorkout({ id: 'x', start_time: `${date}T12:00:00Z` }, c, 'UTC');
  return c.gyms.find((g) => g.id === a.gymId)?.name;
};

describe('one-tap setup', () => {
  it('one gym covers the past and workouts that do not exist yet', () => {
    const c = oneGym(emptyConfig(), ' Iron House ');
    expect(gymOn(c, '2020-01-01')).toBe('Iron House');
    expect(gymOn(c, '2030-01-01')).toBe('Iron House');
  });
  it('splits the history on a day, reusing a gym that has that name', () => {
    const c = splitAt({ ...emptyConfig(), gyms: [{ id: 'g', name: 'Old gym', color: '#000' }] }, '2026-09-08', 'old gym', 'New gym');
    expect(c.gyms).toHaveLength(2);
    expect([gymOn(c, '2026-09-07'), gymOn(c, '2026-09-08'), gymOn(c, '2030-01-01')]).toEqual(['Old gym', 'New gym', 'New gym']);
  });
  it('a second move keeps the first one, in either order', () => {
    for (const days of [['2026-03-01', '2026-09-08'], ['2026-09-08', '2026-03-01']]) {
      const names: Record<string, [string, string]> = { '2026-03-01': ['A', 'B'], '2026-09-08': ['B', 'C'] };
      const c = days.reduce((acc, d) => splitAt(acc, d, ...names[d]), emptyConfig());
      expect(['2026-02-28', '2026-03-01', '2026-09-07', '2026-09-08', '2030-01-01'].map((d) => gymOn(c, d))).toEqual(['A', 'B', 'B', 'C', 'C']);
      expect(c.rules).toHaveLength(3);
    }
  });
  it('answering the same day again only changes the names', () => {
    const c = splitAt(splitAt(emptyConfig(), '2026-03-01', 'A', 'B'), '2026-03-01', 'A', 'C');
    expect([gymOn(c, '2026-02-28'), gymOn(c, '2026-03-01')]).toEqual(['A', 'C']);
    expect(c.rules).toHaveLength(2);
  });
  it('"I train here now" moves only new workouts, and can be corrected the same day', () => {
    let c = oneGym(emptyConfig(), 'A');
    c = { ...c, gyms: [...c.gyms, { id: 'b', name: 'B', color: '#111' }, { id: 'c', name: 'C', color: '#222' }] };
    c = trainHereNow(trainHereNow(c, 'b', '2026-12-22'), 'c', '2026-12-22');
    expect([gymOn(c, '2026-12-21'), gymOn(c, '2026-12-22')]).toEqual(['A', 'C']);
    expect(c.rules).toHaveLength(2);
    expect(currentGym(c, '2026-12-23')?.name).toBe('C');
  });
  it('an old setup file still loads', () => {
    const { routines, merges, ...old } = emptyConfig();
    expect(parseConfig(old)).toEqual(emptyConfig());
    expect(parseConfig({ ...old, merges: { a: 1, b: 'c' }, routines: [{ routineId: 'r', gymId: 'g' }, null] })).toMatchObject({ merges: { b: 'c' }, routines: [{ routineId: 'r', gymId: 'g', from: null }] });
  });
});

describe('duplicate exercises', () => {
  const row = (id: string, date: string, tpl: string, title: string, kg: number) => workout(id, `${date}T10:00:00Z`, [[tpl, title, [set(kg, 8)]]]);
  const ws = [row('1', '2026-01-01', 'T', 'T Bar Row', 30), row('2', '2026-01-08', 'X', 'T Bar Row (Equinox)', 12), row('3', '2026-01-15', 'X', 'T Bar Row (Equinox)', 14)];
  const custom = { X: { id: 'X', title: 'T Bar Row (Equinox)', type: 'weight_reps', is_custom: true } };

  it('suggests joining a custom copy, until answered', () => {
    const ex = summarizeExercises(flattenSets(ws, emptyConfig(), 'UTC'), emptyConfig());
    expect(suggestMerges(ex, custom, emptyConfig()).map((m) => [m.from.templateId, m.into.templateId])).toEqual([['X', 'T']]);
    expect(suggestMerges(ex, custom, keepSeparate(emptyConfig(), 'X'))).toEqual([]);
    expect(suggestMerges(ex, {}, emptyConfig())).toEqual([]);
  });
  it('joins histories under the original name', () => {
    const c = mergeExercise(emptyConfig(), 'X', 'T');
    const [s, ...rest] = summarizeExercises(flattenSets(ws, c, 'UTC'), c);
    expect(rest).toHaveLength(0);
    expect(s.title).toBe('T Bar Row');
    expect(s.joined).toEqual([{ templateId: 'X', title: 'T Bar Row (Equinox)' }]);
    expect(s.byGym[0].sessionCount).toBe(3);
  });
  it('never makes chains or loops', () => {
    let c = mergeExercise(emptyConfig(), 'a', 'b');
    c = mergeExercise(c, 'b', 'c');
    expect(c.merges).toEqual({ a: 'c', b: 'c' });
    expect(mergeExercise(c, 'c', 'a').merges).toEqual({ a: 'c', b: 'c' });
  });
});

describe('records of the last workout', () => {
  it('counts a record at its gym even when another gym has a heavier one', () => {
    const c = splitAt(emptyConfig(), '2026-02-01', 'Old', 'New');
    const ws = [
      workout('1', '2026-01-01T10:00:00Z', [['T', 'Row', [set(30, 8)]]]),
      workout('2', '2026-02-02T10:00:00Z', [['T', 'Row', [set(10, 8)]]]),
      workout('3', '2026-02-09T10:00:00Z', [['T', 'Row', [set(12, 8)]]]),
      workout('4', '2026-02-16T10:00:00Z', [['T', 'Row', [set(12, 9)]]]),
      workout('5', '2026-02-23T10:00:00Z', [['T', 'Row', [set(12, 9)]]]),
    ];
    const rows = flattenSets(ws, c, 'UTC');
    expect(recordsIn(rows, '2')).toEqual({ records: [], firsts: ['T'] });
    expect(recordsIn(rows, '3').records).toMatchObject([{ kind: 'weight', weightKg: 12, before: 10, hiddenBy: 30 }]);
    expect(recordsIn(rows, '4').records).toMatchObject([{ kind: 'e1rm', weightKg: 12, reps: 9 }]);
    expect(recordsIn(rows, '5').records).toEqual([]);
  });
});

describe('sample account', () => {
  it('has one gym change; the visit to the old gym is not one', () => {
    const s = suggestEquipmentChanges(flattenSets(demoWorkouts(), emptyConfig(), 'UTC'));
    expect(s.map((x) => x.date)).toEqual(['2026-09-10']); // first session after the move
  });
  it('sends the tagged visit to the old gym', () => {
    const c = splitAt(emptyConfig(), DEMO_CHANGE_DATE, 'Old gym', 'New gym');
    const tagged = demoWorkouts().filter((w) => assignWorkout(w, c, 'UTC').source === 'tag');
    expect(tagged).toHaveLength(1);
    expect(gymOn(c, '2026-11-05')).toBe('New gym');
  });
});
