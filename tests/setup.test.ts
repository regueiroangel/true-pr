import { describe, expect, it } from 'vitest';
import { assignWorkout } from '../src/lib/assign';
import { suggestEquipmentChanges, suggestMerges } from '../src/lib/insights';
import { demoWorkouts, DEMO_CHANGE_DATE } from '../src/lib/demo';
import { flattenSets, recordsIn, summarizeExercises } from '../src/lib/records';
import { assignVisit, currentGym, firstDay, gymHistory, historyProblem, keepSeparate, mergeExercise, moveBoundary, oneGym, overridePrecedence, settle, splitAt, trainHereFrom, trainHereNow } from '../src/lib/setup';
import { GYM_COLORS } from '../src/lib/ids';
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
  it('takes the last three gyms at once, each with its last day', () => {
    const stays = [{ name: 'C', until: '' }, { name: 'B', until: '2026-09-07' }, { name: 'A', until: '2026-02-28' }];
    expect(historyProblem(stays)).toBeNull();
    const c = gymHistory(emptyConfig(), stays);
    expect(['2020-01-01', '2026-02-28', '2026-03-01', '2026-09-07', '2026-09-08', '2030-01-01'].map((d) => gymOn(c, d))).toEqual(['A', 'A', 'B', 'B', 'C', 'C']);
  });
  it('going back to an earlier gym is one gym with two stretches', () => {
    const c = gymHistory(emptyConfig(), [{ name: 'Home', until: '' }, { name: 'Away', until: '2026-09-07' }, { name: 'Home ', until: '2026-02-28' }]);
    expect(c.gyms).toHaveLength(2);
    expect(['2026-01-01', '2026-05-01', '2026-10-01'].map((d) => gymOn(c, d))).toEqual(['Home', 'Away', 'Home']);
  });
  it('rows without a name do not count, whatever their date', () => {
    const c = gymHistory(emptyConfig(), [{ name: 'B', until: '' }, { name: ' ', until: '2026-09-07' }, { name: 'A', until: '2026-02-28' }]);
    expect(['2026-02-28', '2026-03-01'].map((d) => gymOn(c, d))).toEqual(['A', 'B']);
    expect(gymOn(gymHistory(emptyConfig(), [{ name: 'B', until: '' }, { name: '', until: '2026-09-07' }]), '2020-01-01')).toBe('B');
  });
  it('with an earlier move found, the oldest gym named starts there and what is before stays without a gym', () => {
    // The third row is empty, but its day was found.
    const stays = [{ name: 'B', until: '' }, { name: 'A', until: '2026-09-07' }, { name: '', until: '2026-02-28' }];
    const c = gymHistory(emptyConfig(), stays);
    expect(['2026-02-28', '2026-03-01', '2026-09-08'].map((d) => gymOn(c, d))).toEqual([undefined, 'A', 'B']);
    // Emptying that day says there was no move: everything before goes to the oldest gym.
    expect(gymOn(gymHistory(emptyConfig(), [...stays.slice(0, 2), { name: '', until: '' }]), '2020-01-01')).toBe('A');
    // Moves found beyond the rows on screen count too: the last one before the oldest gym ended.
    const three = [...stays.slice(0, 2), { name: 'Z', until: '2026-02-28' }];
    expect(firstDay(three, ['2025-10-31', '2025-05-31'])).toBe('2025-11-01');
    expect(gymOn(gymHistory(emptyConfig(), three, ['2025-10-31']), '2025-10-31')).toBeUndefined();
    // Always the same gym.
    expect(firstDay([stays[0], { name: '', until: '2026-02-28' }], ['2025-10-31'])).toBeNull();
  });
  it('the first three gyms are blue, red and yellow', () => {
    expect(GYM_COLORS.slice(0, 5)).toEqual(['#1F4BFF', '#DE2A17', '#FFC21A', '#007F55', '#FF9EC7']);
    const c = gymHistory(emptyConfig(), [{ name: 'C', until: '' }, { name: 'B', until: '2026-09-07' }, { name: 'A', until: '2026-02-28' }]);
    expect(c.gyms.map((g) => [g.name, g.color])).toEqual([['A', '#1F4BFF'], ['B', '#DE2A17'], ['C', '#FFC21A']]);
  });
  it('a gym is saved in the colour it was shown in', () => {
    const c = gymHistory(emptyConfig(), settle([{ name: 'C', until: '', color: '#FFC21A' }, { name: 'B', until: '2026-09-07', color: '#DE2A17' }, { name: '', until: '2026-02-28', color: '#1F4BFF' }]));
    expect(c.gyms.map((g) => g.color)).toEqual(['#DE2A17', '#FFC21A']);
  });
  it('a found stretch without a name stays without a gym, wherever it is', () => {
    const at = ['2026-02-28', '2026-03-01', '2026-09-07', '2026-09-08'];
    const middle = settle([{ name: 'C', until: '' }, { name: '', until: '2026-09-07' }, { name: 'A', until: '2026-02-28' }]);
    expect(historyProblem(middle)).toBeNull();
    expect(at.map((d) => gymOn(gymHistory(emptyConfig(), middle), d))).toEqual(['A', undefined, undefined, 'C']);
    const onlyNow = settle([{ name: 'C', until: '' }, { name: '', until: '2026-09-07' }, { name: '', until: '2026-02-28' }]);
    expect(at.map((d) => gymOn(gymHistory(emptyConfig(), onlyNow), d))).toEqual([undefined, undefined, undefined, 'C']);
    // Back at the same gym after a stretch nobody named.
    const back = settle([{ name: 'A', until: '' }, { name: '', until: '2026-09-07' }, { name: 'A', until: '2026-02-28' }]);
    expect(historyProblem(back)).toBeNull();
    expect(at.map((d) => gymOn(gymHistory(emptyConfig(), back), d))).toEqual(['A', undefined, undefined, 'A']);
    // Added by hand, and left empty: it does not count.
    expect(gymOn(gymHistory(emptyConfig(), settle([{ name: 'C', until: '' }, { name: '', until: '' }])), '2020-01-01')).toBe('C');
  });
  it('the same name on both sides of a day means there was no move', () => {
    const c = gymHistory(emptyConfig(), settle([{ name: 'B', until: '' }, { name: 'b ', until: '2026-09-07' }, { name: 'A', until: '2026-02-28' }]));
    expect(c.gyms.map((g) => g.name)).toEqual(['A', 'B']);
    expect(c.rules.map((r) => [r.from, r.to])).toEqual([[null, '2026-02-28'], ['2026-03-01', null]]);
  });
  it('says what is missing in a list of gyms', () => {
    const now = { name: 'B', until: '' };
    expect(historyProblem([{ name: '', until: '' }, { name: 'A', until: '2026-02-28' }])).toEqual({ kind: 'now' });
    expect(historyProblem([now, { name: 'A', until: '' }])).toEqual({ kind: 'date', name: 'A' });
    expect(historyProblem([now, { name: 'b', until: '2026-02-28' }])).toEqual({ kind: 'same', name: 'b' });
    expect(historyProblem([now, { name: 'A', until: '2026-02-28' }, { name: 'C', until: '2026-02-28' }])).toEqual({ kind: 'order', name: 'C', after: 'A' });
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
  it('moves a rough boundary date cleanly between two gyms and refuses inverting a range', () => {
    const c = gymHistory(emptyConfig(), [
      { name: 'C', until: '' },
      { name: 'B', until: '2026-09-17' },
      { name: 'A', until: '2026-06-01' },
    ]);
    const [gymA, gymB, gymC] = c.gyms;
    const fixed = moveBoundary(c, gymB.id, gymC.id, '2026-09-18', '2026-09-08');
    expect(['2026-09-07', '2026-09-08', '2026-09-18'].map((d) => gymOn(fixed, d))).toEqual(['B', 'C', 'C']);
    // Refuses moving the B|C boundary before B even started (would invert B's rule).
    const refused = moveBoundary(c, gymB.id, gymC.id, '2026-09-18', '2026-05-01');
    expect(refused).toBe(c);
    expect(gymOn(refused, '2026-07-01')).toBe('B');
    expect(gymA.name).toBe('A');
  });
  it('trainHereFrom writes a dated rule even when no date rules exist yet', () => {
    const base = { ...emptyConfig(), gyms: [{ id: 'a', name: 'A', color: '#000' }, { id: 'b', name: 'B', color: '#111' }] };
    const next = trainHereFrom(base, 'b', '2026-10-01');
    expect(next.rules).toHaveLength(1);
    expect(next.rules[0]).toMatchObject({ gymId: 'b', from: '2026-10-01', to: null });
    expect(gymOn(next, '2026-09-30')).toBeUndefined();
    expect(gymOn(next, '2026-10-01')).toBe('B');
  });
  it('overridePrecedence overrides routine- and tag-assigned workouts in the moved range', () => {
    const c = {
      ...emptyConfig(),
      gyms: [{ id: 'a', name: 'Old', color: '#000' }, { id: 'b', name: 'New', color: '#111' }],
      routines: [{ routineId: 'r1', gymId: 'a', from: null }],
    };
    const ws = [
      { id: 'w1', start_time: '2026-09-01T10:00:00Z', title: 'Push', routine_id: 'r1', description: null },
      { id: 'w2', start_time: '2026-09-10T10:00:00Z', title: 'Push', routine_id: 'r1', description: null },
      { id: 'w3', start_time: '2026-09-12T10:00:00Z', title: 'Pull', routine_id: null, description: '#old' },
    ];
    const next = overridePrecedence(c, ws, '2026-09-08', null, 'b', 'UTC');
    expect(next.overrides).toEqual({ w2: 'b', w3: 'b' });
    expect(assignWorkout(ws[0], next, 'UTC').gymId).toBe('a');
    expect(assignWorkout(ws[1], next, 'UTC').gymId).toBe('b');
    expect(assignWorkout(ws[2], next, 'UTC').gymId).toBe('b');
  });
  it('assigns a short visit with per-workout overrides', () => {
    const c = oneGym(emptyConfig(), 'Home');
    const withAway = { ...c, gyms: [...c.gyms, { id: 'away', name: 'Away', color: '#111' }] };
    const next = assignVisit(withAway, ['w1', 'w2'], 'away');
    expect(next.overrides).toEqual({ w1: 'away', w2: 'away' });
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
