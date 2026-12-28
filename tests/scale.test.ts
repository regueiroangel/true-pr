import { describe, expect, it } from 'vitest';
import { applyScale, estimateScale } from '../src/lib/scale';
import { flattenSets, summarizeExercises } from '../src/lib/records';
import { splitAt } from '../src/lib/setup';
import { emptyConfig } from '../src/lib/types';
import { set, workout } from './fixtures/synthetic';

const p = (date: string, gymKey: string, e1rm: number) => ({ date, gymKey, e1rm });

describe('estimateScale', () => {
  const move = [p('2026-08-01', 'old', 40), p('2026-08-08', 'old', 42), p('2026-08-15', 'old', 41), p('2026-09-01', 'new', 16), p('2026-09-08', 'new', 17), p('2026-09-15', 'new', 16.4), p('2026-12-01', 'new', 25)];

  it('compares the last sessions before a move with the first after it', () => {
    const e = estimateScale(move, 'old', 'new')!;
    expect(e.ratio).toBeCloseTo(16.4 / 41, 6);
    expect(e.low).toBeLessThan(e.ratio);
    expect(e.high).toBeGreaterThan(e.ratio);
    expect(e).toMatchObject({ otherSessions: 3, refSessions: 3, gapDays: 17 });
  });
  it('is the inverse the other way round', () => {
    expect(estimateScale(move, 'new', 'old')!.ratio).toBeCloseTo(41 / 16.4, 6);
  });
  it('a one-day visit is not a move', () => {
    expect(estimateScale([p('2026-01-01', 'a', 10), p('2026-01-08', 'a', 10), p('2026-01-15', 'b', 20), p('2026-01-22', 'a', 10)], 'a', 'b')).toBeNull();
  });
  it('says nothing when too long passed between the gyms', () => {
    expect(estimateScale([p('2026-01-01', 'a', 10), p('2026-01-08', 'a', 10), p('2026-06-01', 'b', 5), p('2026-06-08', 'b', 5)], 'a', 'b')).toBeNull();
  });
});

describe('applyScale', () => {
  const c0 = splitAt(emptyConfig(), '2026-02-01', 'Old', 'New');
  const [old, now] = c0.gyms.map((g) => g.id);
  const ws = [workout('1', '2026-01-01T10:00:00Z', [['T', 'Row', [set(40, 1)]]]), workout('2', '2026-02-02T10:00:00Z', [['T', 'Row', [set(18, 1)]]])];

  it("puts the history in the current gym's kilograms", () => {
    const c = applyScale(c0, 'T', now, [{ gymId: old, ratio: 0.4 }]);
    const [s] = summarizeExercises(flattenSets(ws, c, 'UTC'), c, {}, now);
    expect(s.scaleGym).toBe(now);
    expect(Object.fromEntries(s.byGym.map((g) => [g.gymKey, g.effective.bestWeight?.value]))).toEqual({ [old]: 16, [now]: 18 });
  });
  it('gives the same answer whatever the reference factor is', () => {
    const c1 = { ...c0, equipment: [{ gymId: now, templateId: 'T', machine: 'Cable', factor: 0.5 }] };
    const c = applyScale(c1, 'T', now, [{ gymId: old, ratio: 0.4 }]);
    expect(c.equipment.find((e) => e.gymId === now)).toEqual(c1.equipment[0]);
    const [s] = summarizeExercises(flattenSets(ws, c, 'UTC'), c, {}, now);
    expect(s.byGym.find((g) => g.gymKey === old)?.effective.bestWeight?.value).toBeCloseTo(16, 6);
  });
  it('never replaces a factor the user typed: the other gym gets the estimate', () => {
    const typed = { gymId: old, templateId: 'T', machine: 'Cable 2:1', factor: 0.5 };
    const c = applyScale({ ...c0, equipment: [typed] }, 'T', now, [{ gymId: old, ratio: 0.4 }]);
    expect(c.equipment.find((e) => e.gymId === old)).toEqual(typed);
    expect(c.equipment.find((e) => e.gymId === now)).toMatchObject({ factor: 1.25, estimated: true });
  });
  it('leaves a gym without a factor as logged', () => {
    const c = { ...c0, equipment: [{ gymId: now, templateId: 'T', machine: '', factor: 0.5 }] };
    const [s] = summarizeExercises(flattenSets(ws, c, 'UTC'), c, {}, now);
    expect(s.byGym.find((g) => g.gymKey === old)?.effective.bestWeight?.value).toBe(40);
  });
});
