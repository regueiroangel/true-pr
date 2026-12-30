import { normTag } from './assign';
import { estimate1RM } from './e1rm';
import { findMoves, type BoundaryOption, type GymFindings, type LoggedSet, type ShiftSummary } from './moves';
import { NO_GYM_KEY, type SetRow } from './records';
import { prevDay } from './setup';
import { median } from './stats';
import type { Config, HevyExerciseTemplate } from './types';

export type ChangeKind = 'recent' | 'date' | 'move' | 'visit';

export interface LogbookColumn {
  templateId: string;
  title: string;
  free: boolean;
}

export interface LogbookRow {
  workoutId: string;
  date: string;
  title: string;
  /** Real logged best working set per column (null if the exercise was not done in this workout). */
  sets: Array<{ weightKg: number; reps: number } | null>;
}

export interface Logbook {
  columns: LogbookColumn[];
  rows: LogbookRow[];
}

export interface ChangeExercise {
  templateId: string;
  title: string;
  before: number;
  after: number;
  ratio: number;
  beforeDate: string;
  afterDate: string;
  changed: boolean;
  lastSet: LoggedSet;
  firstSet: LoggedSet;
  sessions: [number, number];
}

export interface ChangeSuggestion {
  kind: ChangeKind;
  /** First session date after the change (YYYY-MM-DD): a likely first day at the new gym. */
  date: string;
  /** Last workout date before the change. */
  eve: string;
  /** Last workout date of the trailing stretch or visit (same as `date` for a single workout). */
  toDate: string;
  workoutId: string;
  /** All workout IDs in the visit or recent stretch. */
  workoutIds: string[];
  /** 90% credible date window [earliest, latest] for the cut. */
  window: [string, string];
  windowWorkouts: BoundaryOption[];
  sharp: number;
  /** Log Bayes factor used for sorting; never shown raw. */
  score: number;
  /** Detected stretch numbers on each side: matching numbers across moves mean a return to an earlier gym. */
  fromStretch: number;
  toStretch: number;
  /** True when the gym after this cut matches an earlier stretch (A -> B -> A). */
  back: boolean;
  /** Stream (`gymKey`) where this finding was detected. */
  streamKey: string;
  /** Currently assigned gym IDs / detected matches on each side. */
  fromGymId: string | null;
  toGymId: string | null;
  /** For `date` suggestions: the current rule boundary start date that looks off. */
  currentStart: string | null;
  /** Machine exercises crossing the cut, strongest shifts first. */
  exercises: ChangeExercise[];
  /** Total shared machine exercises evaluated across the cut (including unchanged ones). */
  totalMachines: number;
  /** Free weights over the same days, when they held: the person did not change, the machines did. */
  steady: Array<{ templateId: string; title: string; change: number; ratio: number }>;
  /** Shared free-weight shift (e.g. -0.08 = 8% weaker across a break), null when free weights held. */
  freeDrift: number | null;
  /** Real logged sets around the cut (up to 3 workouts before and 3 after) for the split logbook. */
  logbook: Logbook;
}

export interface GymAnalysis {
  findings: GymFindings;
  /** All detected suggestions before filtering by `config.ignored`. */
  all: ChangeSuggestion[];
  /** Open suggestions still to answer, prioritised by kind (`recent`, `date`, `move`, `visit`). */
  open: ChangeSuggestion[];
}

const DAY_MS = 86_400_000;
const KIND_ORDER: Record<ChangeKind, number> = { recent: 0, date: 1, move: 2, visit: 3 };

/** Encode a dismissal entry in `config.ignored` while staying compatible with legacy plain YYYY-MM-DD entries. */
export function dismissKey(kind: ChangeKind, date: string): string {
  return kind === 'move' ? date : `${kind}:${date}`;
}

function indexBestSets(rows: SetRow[]): Map<string, Map<string, { weightKg: number; reps: number; e1rm: number }>> {
  const byWorkout = new Map<string, Map<string, { weightKg: number; reps: number; e1rm: number }>>();
  for (const r of rows) {
    const e = r.added ? r.weightKg : (estimate1RM(r.weightKg, r.reps) ?? 0);
    if (!(e > 0)) continue;
    let map = byWorkout.get(r.workoutId);
    if (!map) {
      map = new Map();
      byWorkout.set(r.workoutId, map);
    }
    const cur = map.get(r.templateId);
    if (!cur || e > cur.e1rm) map.set(r.templateId, { weightKg: r.weightKg, reps: r.reps, e1rm: e });
  }
  return byWorkout;
}

function buildLogbook(
  workouts: GymFindings['workouts'],
  cutIndex: number,
  shifts: ShiftSummary[],
  bestSets: Map<string, Map<string, { weightKg: number; reps: number; e1rm: number }>>,
  allowedGyms: Set<string>,
): Logbook {
  const machines = shifts.filter((s) => !s.free).sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta));
  const free = shifts.filter((s) => s.free).sort((a, b) => a.se - b.se);
  const columns: LogbookColumn[] = [
    ...machines.slice(0, 2).map((s) => ({ templateId: s.templateId, title: s.title, free: false })),
    ...free.slice(0, 1).map((s) => ({ templateId: s.templateId, title: s.title, free: true })),
  ];
  if (columns.length === 0) return { columns: [], rows: [] };
  const colIds = columns.map((c) => c.templateId);
  const fits = (idx: number) => {
    const w = workouts[idx];
    if (!allowedGyms.has(w.gymKey)) return false;
    const m = bestSets.get(w.id);
    return m ? colIds.some((id) => m.has(id)) : false;
  };
  const before: number[] = [];
  for (let i = cutIndex - 1; i >= 0 && before.length < 3; i--) if (fits(i)) before.push(i);
  before.reverse();
  const after: number[] = [];
  for (let i = cutIndex; i < workouts.length && after.length < 3; i++) if (fits(i)) after.push(i);
  const indices = [...before, ...after];
  const rows: LogbookRow[] = indices.map((idx) => {
    const w = workouts[idx];
    const m = bestSets.get(w.id);
    return {
      workoutId: w.id,
      date: w.date,
      title: w.title,
      sets: colIds.map((id) => {
        const s = m?.get(id);
        return s ? { weightKg: s.weightKg, reps: s.reps } : null;
      }),
    };
  });
  return { columns, rows };
}

function summarizeControls(shifts: ShiftSummary[]): { steady: ChangeSuggestion['steady']; freeDrift: number | null } {
  const free = shifts.filter((s) => s.free);
  const steady: ChangeSuggestion['steady'] = [];
  for (const s of free) {
    const change = s.ratio - 1;
    if (Math.abs(change) <= 0.15) steady.push({ templateId: s.templateId, title: s.title, change, ratio: s.ratio });
  }
  steady.sort((a, b) => Math.abs(a.change) - Math.abs(b.change));
  if (free.length === 0) return { steady, freeDrift: null };
  const deltas = free.map((s) => s.delta);
  const med = median(deltas);
  const se = Math.sqrt(1 / free.reduce((acc, s) => acc + 1 / Math.max(0.01, s.se * s.se), 0));
  const freeDrift = Math.abs(med) >= Math.max(0.07, 1.96 * se) ? Math.exp(med) - 1 : null;
  return { steady, freeDrift };
}

function toChangeExercises(shifts: ShiftSummary[]): { exercises: ChangeExercise[]; totalMachines: number } {
  const machines = shifts.filter((s) => !s.free).sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta));
  const changed = machines.filter((s) => s.changed);
  const list = changed.length > 0 ? changed : machines;
  return {
    totalMachines: machines.length,
    exercises: list.map((s) => ({
      templateId: s.templateId,
      title: s.title,
      before: s.before,
      after: s.after,
      ratio: s.ratio,
      beforeDate: s.beforeDate,
      afterDate: s.afterDate,
      changed: s.changed,
      lastSet: s.lastSet,
      firstSet: s.firstSet,
      sessions: s.sessions,
    })),
  };
}

/**
 * Find a touching date-rule boundary when a misfiled stretch runs right up against a neighbouring gym
 * with no other stay in between, and verify that moving the boundary to `newStart` will not invert either rule.
 */
function findTouchingBoundary(
  config: Pick<Config, 'rules'>,
  fromGymId: string,
  toGymId: string,
  newStart: string,
  workouts: GymFindings['workouts'],
  direction: 'late' | 'early',
  range: [number, number],
): string | null {
  let loDate: string;
  let hiDate: string;
  if (direction === 'late') {
    // Tail of `fromGymId` (ending at range[1]) spills into `toGymId` (starting at range[1] + 1).
    const endIdx = range[1];
    if (endIdx + 1 >= workouts.length || workouts[endIdx + 1].gymKey !== toGymId) return null;
    loDate = workouts[endIdx].date;
    hiDate = workouts[endIdx + 1].date;
  } else {
    // Head of `toGymId` (starting at range[0]) spills from `fromGymId` (ending at range[0] - 1).
    const startIdx = range[0];
    if (startIdx <= 0 || workouts[startIdx - 1].gymKey !== fromGymId) return null;
    loDate = workouts[startIdx - 1].date;
    hiDate = workouts[startIdx].date;
  }

  const newEve = prevDay(newStart);
  for (const afterRule of config.rules) {
    if (afterRule.gymId !== toGymId || afterRule.from == null) continue;
    const oldStart = afterRule.from;
    if (oldStart === newStart || oldStart <= loDate || oldStart > hiDate) continue;
    const oldEve = prevDay(oldStart);
    const beforeRule = config.rules.find((r) => r.gymId === fromGymId && r.to === oldEve);
    if (!beforeRule) continue;
    // Never propose a move that would invert either rule.
    if (beforeRule.from != null && newEve < beforeRule.from) continue;
    if (afterRule.to != null && newStart > afterRule.to) continue;
    return oldStart;
  }
  return null;
}

/**
 * Full gym-change analysis: runs the multi-exercise Bayesian change-point model (`src/lib/moves.ts`),
 * classifies each finding (`recent`, `date`, `move`, `visit`) and builds its logbook and evidence.
 */
export function analyzeGymChanges(
  rows: SetRow[],
  config: Pick<Config, 'rules' | 'ignored' | 'gyms'> = { rules: [], ignored: [], gyms: [] },
  templates: Record<string, HevyExerciseTemplate> = {},
): GymAnalysis {
  const findings = findMoves(rows, templates);
  const bestSets = indexBestSets(rows);
  const all: ChangeSuggestion[] = [];

  for (const m of findings.moves) {
    const { exercises, totalMachines } = toChangeExercises(m.shifts);
    const { steady, freeDrift } = summarizeControls(m.shifts);

    let kind: ChangeKind = m.kind;
    let fromGymId: string | null = m.given === NO_GYM_KEY ? null : (m.looksBefore ?? m.given);
    let toGymId: string | null = m.given === NO_GYM_KEY ? null : (m.looksAfter && m.looksAfter !== m.given ? m.looksAfter : null);
    let currentStart: string | null = null;

    if (m.given !== NO_GYM_KEY) {
      if (m.looksAfter && m.looksAfter !== m.given) {
        // Tail of `m.given` matches `m.looksAfter`: only classify as `date` if it directly touches an A|B rule boundary.
        const cur = findTouchingBoundary(config, m.given, m.looksAfter, m.date, findings.workouts, 'late', m.afterRange);
        if (cur) {
          kind = 'date';
          fromGymId = m.given;
          toGymId = m.looksAfter;
          currentStart = cur;
        }
      } else if (m.looksBefore && m.looksBefore !== m.given) {
        // Head of `m.given` matches `m.looksBefore`: only classify as `date` if it directly touches an A|B rule boundary.
        const cur = findTouchingBoundary(config, m.looksBefore, m.given, m.date, findings.workouts, 'early', m.beforeRange);
        if (cur) {
          kind = 'date';
          fromGymId = m.looksBefore;
          toGymId = m.given;
          currentStart = cur;
        }
      }
    }

    const allowedGyms = kind === 'date' && fromGymId && toGymId ? new Set([fromGymId, toGymId]) : new Set([m.given]);
    const logbook = buildLogbook(findings.workouts, m.index, m.shifts, bestSets, allowedGyms);

    const workoutIds =
      kind === 'recent'
        ? findings.workouts.slice(m.afterRange[0], m.afterRange[1] + 1).filter((w) => w.gymKey === m.given).map((w) => w.id)
        : [m.workoutId];
    const toDate = kind === 'recent' ? findings.workouts[m.afterRange[1]].date : m.date;

    all.push({
      kind,
      date: m.date,
      eve: m.eve,
      toDate,
      workoutId: m.workoutId,
      workoutIds,
      window: m.window,
      windowWorkouts: m.windowWorkouts,
      sharp: m.sharp,
      score: m.score,
      fromStretch: m.from,
      toStretch: m.to,
      back: m.back,
      streamKey: m.given,
      fromGymId,
      toGymId,
      currentStart,
      exercises,
      totalMachines,
      steady,
      freeDrift,
      logbook,
    });
  }

  // Only surface visits after the user has set up gyms (first-run setup focuses on full moves).
  if (config.gyms.length > 0) {
    for (const v of findings.visits) {
      const { exercises, totalMachines } = toChangeExercises(v.shifts);
      const { steady, freeDrift } = summarizeControls(v.shifts);
      const logbook = buildLogbook(findings.workouts, v.from, v.shifts, bestSets, new Set([v.given]));
      all.push({
        kind: 'visit',
        date: v.dates[0],
        eve: v.eve,
        toDate: v.dates[1],
        workoutId: v.workoutIds[0],
        workoutIds: v.workoutIds,
        window: v.dates,
        windowWorkouts: v.workoutIds.map((id, i) => ({
          index: v.from + i,
          workoutId: id,
          date: findings.workouts[v.from + i].date,
          share: 1 / v.workoutIds.length,
        })),
        sharp: 1,
        score: v.score,
        fromStretch: v.at,
        toStretch: v.gym,
        back: false,
        streamKey: v.given,
        fromGymId: v.given === NO_GYM_KEY ? null : v.given,
        toGymId: v.looks && v.looks !== v.given ? v.looks : null,
        currentStart: null,
        exercises,
        totalMachines,
        steady,
        freeDrift,
        logbook,
      });
    }
  }

  all.sort((a, b) => KIND_ORDER[a.kind] - KIND_ORDER[b.kind] || b.score - a.score || b.date.localeCompare(a.date));
  return { findings, all, open: openSuggestions(all, config) };
}

/**
 * Looks for dates where machine exercises change together while accounting for strength drift,
 * free-weight controls, regional injuries, noisy first sessions and multiple moves.
 * Suggestion only: the user decides.
 */
export function suggestEquipmentChanges(rows: SetRow[], templates: Record<string, HevyExerciseTemplate> = {}): ChangeSuggestion[] {
  return analyzeGymChanges(rows, { rules: [], ignored: [], gyms: [] }, templates).all;
}

const daysApart = (a: string, b: string): number => Math.abs(Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / DAY_MS;

function isIgnored(s: ChangeSuggestion, ignored: string[]): boolean {
  const [lo, hi] = s.window;
  return ignored.some((entry) => {
    const colon = entry.indexOf(':');
    const scope = colon >= 0 ? entry.slice(0, colon) : 'all';
    const d = colon >= 0 ? entry.slice(colon + 1) : entry;
    // Kind-scoped dismissals (visit/recent/date) never suppress a full move later.
    if (scope !== 'all' && scope !== 'move' && scope !== s.kind) return false;
    return d === s.date || (d >= lo && d <= hi) || daysApart(d, s.date) <= 7;
  });
}

/** Suggestions still to answer: not dismissed (kind-aware within its window or +/-7 days) and not already split by a date rule. */
export function openSuggestions(all: ChangeSuggestion[], config: Pick<Config, 'rules' | 'ignored'>): ChangeSuggestion[] {
  return all.filter((s) => {
    if (isIgnored(s, config.ignored)) return false;
    if (s.kind === 'date' || s.kind === 'visit') return true;
    // If suggestions were computed before applying config rules (unassigned stream), hide moves already covered by a rule boundary.
    if (s.streamKey !== NO_GYM_KEY) return true;
    const from = s.eve < s.date ? s.eve : prevDay(s.date);
    return !config.rules.some((r) => (r.from != null && r.from > from && r.from <= s.date) || (r.to != null && r.to >= from && r.to < s.date));
  });
}

export interface MergeSuggestion {
  from: { templateId: string; title: string };
  into: { templateId: string; title: string };
}

/**
 * Hevy's help suggests one custom exercise per gym ("Bench Press (Equinox Gym)"), which splits the
 * history. A custom exercise named like another one plus something else is probably that.
 */
export function suggestMerges(
  exercises: Array<{ templateId: string; title: string }>,
  templates: Record<string, HevyExerciseTemplate>,
  config: Pick<Config, 'merges'>,
): MergeSuggestion[] {
  const all = exercises.map((e) => ({ templateId: e.templateId, title: e.title, key: normTag(e.title) })).filter((e) => e.key.length >= 4);
  const out: MergeSuggestion[] = [];
  for (const e of all) {
    if (!templates[e.templateId]?.is_custom || config.merges[e.templateId]) continue;
    const base = all
      .filter((b) => b.templateId !== e.templateId && e.key.startsWith(b.key) && (e.key !== b.key || !templates[b.templateId]?.is_custom || b.templateId < e.templateId))
      .sort((a, b) => b.key.length - a.key.length)[0];
    if (base) out.push({ from: { templateId: e.templateId, title: e.title }, into: { templateId: base.templateId, title: base.title } });
  }
  return out;
}
