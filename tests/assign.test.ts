import { describe, expect, it } from 'vitest';
import { assignWorkout, findOverlaps, localDate, pickRule } from '../src/lib/assign';
import { NO_GYM, type DateRule } from '../src/lib/types';

const gyms = [
  { id: 'A', name: 'Old gym', color: '#000' },
  { id: 'B', name: 'New gym', color: '#fff' },
];
const rule = (id: string, gymId: string, from: string | null, to: string | null, createdAt = 0): DateRule => ({ id, gymId, from, to, createdAt });
const at = (date: string) => ({ id: `w-${date}`, start_time: `${date}T12:00:00Z` });

describe('localDate', () => {
  it('uses the given time zone', () => {
    // 23:30 UTC on 7 Sep is already 8 Sep in Madrid (UTC+2).
    expect(localDate('2026-09-07T23:30:00Z', 'Europe/Madrid')).toBe('2026-09-08');
    expect(localDate('2026-09-07T23:30:00Z', 'UTC')).toBe('2026-09-07');
  });
});

describe('date-range assignment', () => {
  const config = { gyms, overrides: {}, rules: [rule('r1', 'A', null, '2026-09-07'), rule('r2', 'B', '2026-09-08', null)] };

  it('includes both edges of a range', () => {
    expect(assignWorkout(at('2026-09-07'), config, 'UTC').gymId).toBe('A');
    expect(assignWorkout(at('2026-09-08'), config, 'UTC').gymId).toBe('B');
  });
  it('closed range: inclusive from and to, outside is unassigned', () => {
    const c = { gyms, overrides: {}, rules: [rule('r', 'A', '2026-01-10', '2026-01-20')] };
    expect(assignWorkout(at('2026-01-10'), c, 'UTC').gymId).toBe('A');
    expect(assignWorkout(at('2026-01-20'), c, 'UTC').gymId).toBe('A');
    expect(assignWorkout(at('2026-01-09'), c, 'UTC')).toEqual({ gymId: null, source: 'none' });
    expect(assignWorkout(at('2026-01-21'), c, 'UTC').gymId).toBeNull();
  });
  it('assigns by local date, not UTC date', () => {
    const w = { id: 'late', start_time: '2026-09-07T23:30:00Z' };
    expect(assignWorkout(w, config, 'Europe/Madrid').gymId).toBe('B');
    expect(assignWorkout(w, config, 'UTC').gymId).toBe('A');
  });
  it('overlap: the rule that starts latest wins', () => {
    const rules = [rule('wide', 'A', '2026-01-01', '2026-12-31'), rule('trip', 'B', '2026-06-10', '2026-06-20')];
    expect(pickRule(rules, '2026-06-15')?.id).toBe('trip');
    expect(pickRule(rules, '2026-06-21')?.id).toBe('wide');
  });
  it('overlap with equal starts: most recently created wins', () => {
    const rules = [rule('old', 'A', '2026-01-01', null, 1), rule('new', 'B', '2026-01-01', null, 2)];
    expect(pickRule(rules, '2026-03-01')?.id).toBe('new');
  });
  it('a manual override beats every rule', () => {
    const c = { ...config, overrides: { 'w-2026-10-01': 'A' } };
    expect(assignWorkout(at('2026-10-01'), c, 'UTC')).toEqual({ gymId: 'A', source: 'override' });
  });
  it('override to "no gym" removes the assignment', () => {
    const c = { ...config, overrides: { 'w-2026-10-01': NO_GYM } };
    expect(assignWorkout(at('2026-10-01'), c, 'UTC')).toEqual({ gymId: null, source: 'override' });
  });
  it('ignores rules and overrides that point to a deleted gym', () => {
    const c = { gyms: [gyms[0]], overrides: { 'w-2026-10-01': 'B' }, rules: [rule('r2', 'B', '2026-09-08', null)] };
    expect(assignWorkout(at('2026-10-01'), c, 'UTC').gymId).toBeNull();
  });
  it('reports overlaps between different gyms only', () => {
    const rules = [rule('a', 'A', null, '2026-09-08'), rule('b', 'B', '2026-09-08', null), rule('a2', 'A', '2026-01-01', '2026-02-01')];
    const o = findOverlaps(rules);
    expect(o).toHaveLength(1);
    expect([o[0].a.id, o[0].b.id]).toEqual(['a', 'b']);
    expect(findOverlaps([rule('a', 'A', null, '2026-09-07'), rule('b', 'B', '2026-09-08', null)])).toHaveLength(0);
  });
});
