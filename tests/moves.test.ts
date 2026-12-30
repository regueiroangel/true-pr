import { describe, expect, it } from 'vitest';
import { analyzeGymChanges, dismissKey, openSuggestions } from '../src/lib/insights';
import { findMoves } from '../src/lib/moves';
import { flattenSets } from '../src/lib/records';
import { assignVisit, gymHistory, moveBoundary, oneGym, prevDay } from '../src/lib/setup';
import { emptyConfig } from '../src/lib/types';
import { LIFTER_TEMPLATES, simulateLifter, type LifterOpt } from './fixtures/lifter';

const N = 40;
const BASE = 3000;

function scoreScenario(opt: LifterOpt, n = N) {
  let truth = 0;
  let found = 0;
  let exact = 0;
  let falsePos = 0;
  let mixed = 0;
  let returns = 0;
  let returnChecks = 0;
  let falseReturn = 0;

  for (let i = 1; i <= n; i++) {
    const sim = simulateLifter(BASE + i, opt);
    const rows = flattenSets(sim.workouts, emptyConfig(), 'UTC', LIFTER_TEMPLATES);
    const h = findMoves(rows, LIFTER_TEMPLATES);
    if (h.mixed) mixed++;
    truth += sim.moves.length;
    const left = new Set(h.moves.map((m) => m.index));
    for (const m of sim.moves) {
      const hit = [...left].filter((f) => Math.abs(f - m) <= 4).sort((a, b) => Math.abs(a - m) - Math.abs(b - m))[0];
      if (hit == null) continue;
      left.delete(hit);
      found++;
      if (hit === m) exact++;
    }
    falsePos += left.size;
    if (opt.stays.length === 3 && opt.stays[0][1] === opt.stays[2][1]) {
      returnChecks++;
      const g = (w: number) => h.stretches.find((s) => s.from <= w && w <= s.to)?.gym;
      if (g(5) === g(opt.stays[0][0] + opt.stays[1][0] + 15) && g(5) !== g(opt.stays[0][0] + 15)) returns++;
    }
    if (opt.cLikeEarlyA) {
      const g = (w: number) => h.stretches.find((s) => s.from <= w && w <= s.to)?.gym;
      if (g(5) === g(sim.workouts.length - 5)) falseReturn++;
    }
  }
  return { truth, found, exact, falsePos, mixed, returns, returnChecks, falseReturn };
}

describe('gym-change detection: false-positive resistance', () => {
  const quietCases: Array<[string, LifterOpt, number]> = [
    ['steady training', { stays: [[120, 'A']] }, 1],
    ['deload every ~6 weeks', { stays: [[120, 'A']], deloads: 0.06 }, 1],
    ['2-4 month layoff', { stays: [[120, 'A']], layoff: true }, 1],
    ['regional injury (-36%) with free weights', { stays: [[120, 'A']], injury: true }, 1],
    ['regional injury (-36%) without free weights', { stays: [[120, 'A']], injury: true, free: false }, 1],
    ['programme change (12 -> 5 reps)', { stays: [[120, 'A']], program: true }, 1],
    ['single machine replaced', { stays: [[120, 'A']], swap: true }, 1],
    ['fast beginner ramp (+60-120% in first 3 weeks)', { stays: [[120, 'A']], fastBeginner: true }, 1],
  ];

  it.each(quietCases)('%s stays quiet', (_, opt, maxFalse) => {
    const r = scoreScenario(opt);
    expect(r.falsePos).toBeLessThanOrEqual(maxFalse);
  });

  it('alternating gyms every workout is flagged as mixed with no false date splits', () => {
    const opt: LifterOpt = { stays: Array.from({ length: 50 }, (_, i) => [1, i % 2 ? 'B' : 'A'] as [number, string]), split: 'full' };
    const r = scoreScenario(opt, 25);
    expect(r.mixed / 25).toBeGreaterThanOrEqual(0.85);
    expect(r.falsePos).toBe(0);
  });
});

describe('gym-change detection: recall, accuracy and returns', () => {
  it('finds ordinary single moves with high recall and exact date pinning', () => {
    const r = scoreScenario({ stays: [[60, 'A'], [50, 'B']] });
    expect(r.found / r.truth).toBeGreaterThanOrEqual(0.92);
    expect(r.exact / r.found).toBeGreaterThanOrEqual(0.85);
    expect(r.falsePos).toBeLessThanOrEqual(1);
  });

  it('finds moderate 15-30% machine shifts (invisible to a 35% threshold)', () => {
    const r = scoreScenario({ stays: [[60, 'A'], [50, 'B']], ratio: [0.15, 0.3] });
    expect(r.found / r.truth).toBeGreaterThanOrEqual(0.9);
    expect(r.falsePos).toBeLessThanOrEqual(1);
  });

  it('pins the exact move day even when day 1 at the new gym has wild exploratory guesses', () => {
    const r = scoreScenario({ stays: [[60, 'A'], [50, 'B']], wildFirstDay: true });
    expect(r.found / r.truth).toBeGreaterThanOrEqual(0.92);
    expect(r.exact / r.found).toBeGreaterThanOrEqual(0.85);
    expect(r.falsePos).toBeLessThanOrEqual(2);
  });

  it('finds moves across a 1-3 month layoff', () => {
    const r = scoreScenario({ stays: [[60, 'A'], [50, 'B']], layoffAtMove: true });
    expect(r.found / r.truth).toBeGreaterThanOrEqual(0.85);
    expect(r.falsePos).toBeLessThanOrEqual(2);
  });

  it('finds moves on a PPL split and pins the boundary accurately', () => {
    const r = scoreScenario({ stays: [[60, 'A'], [50, 'B']], split: 'ppl' });
    expect(r.found / r.truth).toBeGreaterThanOrEqual(0.9);
    expect(r.exact / r.found).toBeGreaterThanOrEqual(0.8);
  });

  it('recognises returning to a previous gym (A -> B -> A)', () => {
    const r = scoreScenario({ stays: [[50, 'A'], [40, 'B'], [50, 'A']] });
    expect(r.found / r.truth).toBeGreaterThanOrEqual(0.9);
    expect(r.returns / r.returnChecks).toBeGreaterThanOrEqual(0.9);
  });

  it('does not falsely merge A and C when C happens to match early A weights (A -> B -> C)', () => {
    const r = scoreScenario({ stays: [[90, 'A'], [35, 'B'], [55, 'C']], cLikeEarlyA: true, fastBeginner: true }, 30);
    expect(r.found / r.truth).toBeGreaterThanOrEqual(0.9);
    expect(r.falseReturn).toBe(0);
    expect(r.falsePos).toBeLessThanOrEqual(2);
  });
});

describe('setup-aware detection (known gyms, rough dates, recent moves, visits)', () => {
  const dayOf = (sim: ReturnType<typeof simulateLifter>, i: number) => sim.workouts[i].start_time.slice(0, 10);

  it('stays completely silent when the user already set accurate dates', () => {
    let asks = 0;
    for (let i = 1; i <= 30; i++) {
      const sim = simulateLifter(9000 + i, { stays: [[50, 'A'], [40, 'B'], [40, 'A']] });
      const cfg = gymHistory(emptyConfig(), [
        { name: 'Home', until: '' },
        { name: 'Away', until: prevDay(dayOf(sim, 90)) },
        { name: 'Home', until: prevDay(dayOf(sim, 50)) },
      ]);
      const rows = flattenSets(sim.workouts, cfg, 'UTC', LIFTER_TEMPLATES);
      if (analyzeGymChanges(rows, cfg, LIFTER_TEMPLATES).open.length > 0) asks++;
    }
    expect(asks).toBe(0);
  });

  it('detects rough move dates (both late and early) as boundary corrections and fixes them in one tap', () => {
    let lateDetected = 0;
    let earlyDetected = 0;
    for (let i = 1; i <= 25; i++) {
      const sim = simulateLifter(9200 + i, { stays: [[50, 'A'], [50, 'B']], split: 'full' });
      const exactDay = dayOf(sim, 50);

      // Typed 4 workouts late
      const lateStart = dayOf(sim, 54);
      const lateCfg = gymHistory(emptyConfig(), [{ name: 'New', until: '' }, { name: 'Old', until: prevDay(lateStart) }]);
      const lateOpen = analyzeGymChanges(flattenSets(sim.workouts, lateCfg, 'UTC', LIFTER_TEMPLATES), lateCfg, LIFTER_TEMPLATES).open;
      const lateFix = lateOpen.find((s) => s.kind === 'date');
      if (lateFix && lateFix.date === exactDay && lateFix.currentStart === lateStart) {
        lateDetected++;
        const fixed = moveBoundary(lateCfg, lateFix.fromGymId!, lateFix.toGymId!, lateFix.currentStart!, lateFix.date);
        expect(analyzeGymChanges(flattenSets(sim.workouts, fixed, 'UTC', LIFTER_TEMPLATES), fixed, LIFTER_TEMPLATES).open).toEqual([]);
      }

      // Typed 4 workouts early
      const earlyStart = dayOf(sim, 46);
      const earlyCfg = gymHistory(emptyConfig(), [{ name: 'New', until: '' }, { name: 'Old', until: prevDay(earlyStart) }]);
      const earlyOpen = analyzeGymChanges(flattenSets(sim.workouts, earlyCfg, 'UTC', LIFTER_TEMPLATES), earlyCfg, LIFTER_TEMPLATES).open;
      const earlyFix = earlyOpen.find((s) => s.kind === 'date');
      if (earlyFix && earlyFix.date === exactDay && earlyFix.currentStart === earlyStart) earlyDetected++;
    }
    expect(lateDetected).toBeGreaterThanOrEqual(22);
    expect(earlyDetected).toBeGreaterThanOrEqual(22);
  });

  it('flags a very recent move (2 workouts at a new gym) with all trailing workoutIds', () => {
    let hit = 0;
    for (let i = 1; i <= 25; i++) {
      const sim = simulateLifter(9400 + i, { stays: [[60, 'A'], [2, 'B']], split: 'full' });
      const cfg = oneGym(emptyConfig(), 'Home');
      const open = analyzeGymChanges(flattenSets(sim.workouts, cfg, 'UTC', LIFTER_TEMPLATES), cfg, LIFTER_TEMPLATES).open;
      const rec = open.find((s) => s.kind === 'recent' && s.date === dayOf(sim, 60));
      if (rec) {
        expect(rec.workoutIds).toEqual([sim.workouts[60].id, sim.workouts[61].id]);
        hit++;
      }
    }
    expect(hit).toBeGreaterThanOrEqual(21);
  });

  it('never fires recent on 1-2 workouts at the tail of a gym left long ago', () => {
    let wrongRecent = 0;
    for (let i = 1; i <= 20; i++) {
      const sim = simulateLifter(9500 + i, { stays: [[50, 'A'], [2, 'V'], [60, 'B']], split: 'full' });
      // File the 2 V workouts under A, with B accurately starting at 52.
      const cfg = gymHistory(emptyConfig(), [{ name: 'B', until: '' }, { name: 'A', until: prevDay(dayOf(sim, 52)) }]);
      const open = analyzeGymChanges(flattenSets(sim.workouts, cfg, 'UTC', LIFTER_TEMPLATES), cfg, LIFTER_TEMPLATES).open;
      if (open.some((s) => s.kind === 'recent')) wrongRecent++;
    }
    expect(wrongRecent).toBe(0);
  });

  it('recognises an unrecorded return (A|B recorded -> returns to A) as move from B to A, never a date card or B->B', () => {
    let validReturn = 0;
    let badCard = 0;
    for (let i = 1; i <= 20; i++) {
      const sim = simulateLifter(9550 + i, { stays: [[50, 'A'], [40, 'B'], [40, 'A']], split: 'full' });
      const cfg = gymHistory(emptyConfig(), [{ name: 'B', until: '' }, { name: 'A', until: prevDay(dayOf(sim, 50)) }]);
      const gymA = cfg.gyms.find((g) => g.name === 'A')!.id;
      const gymB = cfg.gyms.find((g) => g.name === 'B')!.id;
      const open = analyzeGymChanges(flattenSets(sim.workouts, cfg, 'UTC', LIFTER_TEMPLATES), cfg, LIFTER_TEMPLATES).open;
      if (open.some((s) => s.kind === 'date' || (s.fromGymId === gymB && s.toGymId === gymB))) badCard++;
      if (open.some((s) => s.kind === 'move' && s.fromGymId === gymB && s.toGymId === gymA)) validReturn++;
    }
    expect(badCard).toBe(0);
    expect(validReturn).toBeGreaterThanOrEqual(17);
  });

  it('does not turn an unrecorded A->B->A->B return into a date card pointing at the old A|B boundary', () => {
    let badDate = 0;
    for (let i = 1; i <= 20; i++) {
      const sim = simulateLifter(9580 + i, { stays: [[45, 'A'], [35, 'B'], [45, 'A'], [35, 'B']], split: 'full' });
      // User recorded A -> B -> A, leaving the last return to B unrecorded.
      const cfg = gymHistory(emptyConfig(), [
        { name: 'A', until: '' },
        { name: 'B', until: prevDay(dayOf(sim, 80)) },
        { name: 'A', until: prevDay(dayOf(sim, 45)) },
      ]);
      const open = analyzeGymChanges(flattenSets(sim.workouts, cfg, 'UTC', LIFTER_TEMPLATES), cfg, LIFTER_TEMPLATES).open;
      if (open.some((s) => s.kind === 'date')) badDate++;
    }
    expect(badDate).toBe(0);
  });

  it('isolates mixed alternating streams so a clear move in another gym stream is still detected', () => {
    let found = 0;
    for (let i = 1; i <= 15; i++) {
      const stays: Array<[number, string]> = [
        ...Array.from({ length: 40 }, (_, k) => [1, k % 2 ? 'X' : 'A'] as [number, string]),
        [45, 'B'],
        [45, 'C'],
      ];
      const sim = simulateLifter(9650 + i, { stays, split: 'full' });
      const cfg = gymHistory(emptyConfig(), [{ name: 'Current', until: '' }, { name: 'OldMixed', until: prevDay(dayOf(sim, 40)) }]);
      const res = analyzeGymChanges(flattenSets(sim.workouts, cfg, 'UTC', LIFTER_TEMPLATES), cfg, LIFTER_TEMPLATES);
      if (res.open.some((s) => s.kind === 'move' && Math.abs(Date.parse(s.date) - Date.parse(dayOf(sim, 85))) <= 12 * 86_400_000)) found++;
    }
    expect(found).toBeGreaterThanOrEqual(13);
  });

  it('dismissing a visit or recent card never suppresses a full move nearby, and logbook stays inside its stream', () => {
    const sim = simulateLifter(9701, { stays: [[50, 'A'], [1, 'V'], [1, 'A'], [40, 'B']], split: 'full' });
    const moveDate = dayOf(sim, 52);
    const visitId = sim.workouts[50].id;
    const base = oneGym(emptyConfig(), 'Home');
    const cfg = { ...base, gyms: [...base.gyms, { id: 'v', name: 'Hotel', color: '#111' }], overrides: { [visitId]: 'v' } };
    const analysis = analyzeGymChanges(flattenSets(sim.workouts, cfg, 'UTC', LIFTER_TEMPLATES), cfg, LIFTER_TEMPLATES);
    const move = analysis.open.find((s) => s.kind === 'move');
    expect(move).toBeDefined();
    // Logbook must not include the tagged Hotel visit row.
    expect(move!.logbook.rows.some((r) => r.workoutId === visitId)).toBe(false);
    // Dismissing a visit or recent suggestion near moveDate must not hide the full move.
    expect(openSuggestions(analysis.all, { ...cfg, ignored: [dismissKey('visit', moveDate), dismissKey('recent', moveDate)] })).toHaveLength(1);
    expect(openSuggestions(analysis.all, { ...cfg, ignored: [dismissKey('move', moveDate)] })).toEqual([]);
  });

  it('finds a short 3-workout visit as a single visit finding and assigns it cleanly', () => {
    let hit = 0;
    for (let i = 1; i <= 25; i++) {
      const sim = simulateLifter(9600 + i, { stays: [[50, 'A'], [3, 'B'], [50, 'A']], split: 'full' });
      const cfg = oneGym(emptyConfig(), 'Home');
      const open = analyzeGymChanges(flattenSets(sim.workouts, cfg, 'UTC', LIFTER_TEMPLATES), cfg, LIFTER_TEMPLATES).open;
      const visit = open.find((s) => s.kind === 'visit');
      if (visit && visit.workoutIds.length === 3) {
        hit++;
        const next = assignVisit(cfg, visit.workoutIds, 'other-gym');
        expect(Object.keys(next.overrides)).toHaveLength(3);
      }
    }
    expect(hit).toBeGreaterThanOrEqual(21);
  });
});
