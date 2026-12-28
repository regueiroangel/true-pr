import { describe, expect, it } from 'vitest';
import { applyScale } from '../src/lib/scale';
import { flattenSets, summarizeExercises } from '../src/lib/records';
import { splitAt } from '../src/lib/setup';
import { emptyConfig } from '../src/lib/types';
import { set, workout } from './fixtures/synthetic';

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
