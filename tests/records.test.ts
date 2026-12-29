import { describe, expect, it } from 'vitest';
import { comparable, computeRecords, flattenSets, NO_GYM_KEY, sessionSeries, summarizeExercises } from '../src/lib/records';
import { emptyConfig, type Config } from '../src/lib/types';
import { CURL, gymChangeWorkouts, set, TBAR, workout } from './fixtures/synthetic';

function config(partial: Partial<Config> = {}): Config {
  return {
    ...emptyConfig(),
    gyms: [
      { id: 'A', name: 'Old gym', color: '#111' },
      { id: 'B', name: 'New gym', color: '#222' },
    ],
    rules: [
      { id: 'r1', gymId: 'A', from: null, to: '2026-09-07', createdAt: 1 },
      { id: 'r2', gymId: 'B', from: '2026-09-08', to: null, createdAt: 2 },
    ],
    ...partial,
  };
}

describe('flattenSets', () => {
  it('drops warmups by default, and sets without weight or reps', () => {
    const rows = flattenSets(gymChangeWorkouts, config(), 'UTC');
    expect(rows.some((r) => r.type === 'warmup')).toBe(false);
    expect(rows.filter((r) => r.templateId === 'BENCH001')).toHaveLength(0);
    expect(rows.filter((r) => r.templateId === TBAR)).toHaveLength(8);
  });
  it('keeps warmups when asked', () => {
    const rows = flattenSets(gymChangeWorkouts, config({ includeWarmups: true }), 'UTC');
    expect(rows.filter((r) => r.templateId === TBAR)).toHaveLength(9);
  });
});

describe('exercise names', () => {
  it('uses the name of the exercise, not the title of one workout in another language', () => {
    const ws = [workout('a', '2026-01-01T10:00:00Z', [[TBAR, 'Remo en T', [set(50, 5)]]])];
    const template = { id: TBAR, title: 'T Bar Row', type: 'weight_reps', equipment: 'machine', primary_muscle_group: 'upper_back', secondary_muscle_groups: [], is_custom: false };
    expect(flattenSets(ws, config(), 'UTC', { [TBAR]: template })[0].exerciseTitle).toBe('T Bar Row');
    expect(flattenSets(ws, config(), 'UTC')[0].exerciseTitle).toBe('Remo en T');
  });
});

describe('computeRecords', () => {
  it('best weight prefers more reps on a weight tie, then the earlier date', () => {
    const ws = [
      workout('a', '2026-01-01T10:00:00Z', [[TBAR, 'T', [set(50, 5)]]]),
      workout('b', '2026-01-02T10:00:00Z', [[TBAR, 'T', [set(50, 8)]]]),
      workout('c', '2026-01-03T10:00:00Z', [[TBAR, 'T', [set(50, 8)]]]),
    ];
    const r = computeRecords(flattenSets(ws, config({ rules: [] }), 'UTC'));
    expect(r.bestWeight).toMatchObject({ value: 50, reps: 8, workoutId: 'b' });
  });
  it('e1RM and volume ties keep the first occurrence', () => {
    const ws = [
      workout('a', '2026-01-01T10:00:00Z', [[TBAR, 'T', [set(75, 10)]]]),
      workout('b', '2026-01-02T10:00:00Z', [[TBAR, 'T', [set(75, 10)]]]),
    ];
    const r = computeRecords(flattenSets(ws, config({ rules: [] }), 'UTC'));
    expect(r.bestE1rm).toMatchObject({ workoutId: 'a' });
    expect(r.bestE1rm!.value).toBeCloseTo(100);
    expect(r.bestVolume).toMatchObject({ value: 750, workoutId: 'a' });
  });
  it('the three records can come from different sets', () => {
    const ws = [workout('a', '2026-01-01T10:00:00Z', [[TBAR, 'T', [set(100, 1), set(85, 8), set(50, 20)]]])];
    const r = computeRecords(flattenSets(ws, config({ rules: [] }), 'UTC'));
    expect(r.bestWeight!.weightKg).toBe(100); // e1RM 100
    expect(r.bestE1rm!.weightKg).toBe(85); // 85 / 0.81 = 104.9
    expect(r.bestVolume!.weightKg).toBe(50); // 50 x 20 = 1000
  });
  it('applies a factor to every record', () => {
    const ws = [workout('a', '2026-01-01T10:00:00Z', [[CURL, 'Curl', [set(30, 10)]]])];
    const r = computeRecords(flattenSets(ws, config({ rules: [] }), 'UTC'), 0.5);
    expect(r.bestWeight!.value).toBe(15);
    expect(r.bestWeight!.weightKg).toBe(30);
    expect(r.bestE1rm!.value).toBeCloseTo(20);
    expect(r.bestVolume!.value).toBe(150);
  });
  it('returns nulls for no sets', () => {
    expect(computeRecords([])).toEqual({ bestWeight: null, bestE1rm: null, bestVolume: null });
  });
});

describe('summarizeExercises: records per gym', () => {
  it('separates the old machine (28 kg) from the new one (15 kg)', () => {
    const c = config();
    const s = summarizeExercises(flattenSets(gymChangeWorkouts, c, 'UTC'), c);
    const tbar = s.find((e) => e.templateId === TBAR)!;
    const a = tbar.byGym.find((g) => g.gymKey === 'A')!;
    const b = tbar.byGym.find((g) => g.gymKey === 'B')!;
    expect(a.raw.bestWeight!.value).toBe(28);
    expect(b.raw.bestWeight!.value).toBe(15);
    expect(tbar.overall.bestWeight!.value).toBe(28);
    expect(tbar.overallGymKey.bestWeight).toBe('A');
    expect(a.sessionCount).toBe(2);
    expect(b.firstDate).toBe('2026-09-08');
    expect(tbar.byGym[0].gymKey).toBe('B'); // most recent gym first
  });
  it('puts unassigned workouts in their own bucket', () => {
    const c = config({ rules: [] });
    const s = summarizeExercises(flattenSets(gymChangeWorkouts, c, 'UTC'), c);
    expect(s.find((e) => e.templateId === TBAR)!.byGym.map((g) => g.gymKey)).toEqual([NO_GYM_KEY]);
  });
  it('computes effective records with the gym factor and leaves raw untouched', () => {
    const c = config({ equipment: [
      { gymId: 'A', templateId: CURL, machine: 'Old cable 2:1', factor: 0.5 },
      { gymId: 'B', templateId: CURL, machine: 'New cable 1:1', factor: 1 },
    ] });
    const s = summarizeExercises(flattenSets(gymChangeWorkouts, c, 'UTC'), c);
    const curl = s.find((e) => e.templateId === CURL)!;
    const a = curl.byGym.find((g) => g.gymKey === 'A')!;
    const b = curl.byGym.find((g) => g.gymKey === 'B')!;
    expect(a.raw.bestWeight!.value).toBe(30);
    expect(a.effective.bestWeight!.value).toBe(15);
    expect(b.effective.bestWeight!.value).toBe(15);
    expect(comparable(a, b)).toBe('effective');
  });
  it('different gyms without calibration are not comparable', () => {
    const c = config();
    const s = summarizeExercises(flattenSets(gymChangeWorkouts, c, 'UTC'), c);
    const tbar = s.find((e) => e.templateId === TBAR)!;
    expect(comparable(tbar.byGym[0], tbar.byGym[1])).toBe('no');
    expect(comparable(tbar.byGym[0], tbar.byGym[0])).toBe('same');
  });
});

describe('sessionSeries', () => {
  it('keeps the best e1RM set per workout', () => {
    const c = config();
    const pts = sessionSeries(flattenSets(gymChangeWorkouts, c, 'UTC'), TBAR);
    expect(pts.map((p) => p.workoutId)).toEqual(['w1', 'w2', 'w3', 'w4']);
    expect(pts[0].gymKey).toBe('A');
    expect(pts[3].gymKey).toBe('B');
  });
});
