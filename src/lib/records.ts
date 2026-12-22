import { estimate1RM } from './e1rm';
import { assignWorkout, localDate, type Assignment } from './assign';
import { equipmentInfo, type EquipmentInfo } from './effective';
import type { Config, HevyExerciseTemplate, HevyWorkout } from './types';

export const NO_GYM_KEY = 'none';

/** One working set, flattened, with its gym attached. */
export interface SetRow {
  workoutId: string;
  workoutTitle: string;
  startTime: string;
  date: string; // local YYYY-MM-DD
  templateId: string; // after joining duplicates
  sourceId: string; // as logged in Hevy
  exerciseTitle: string;
  setIndex: number;
  type: string;
  weightKg: number;
  reps: number;
  gymKey: string; // gym id or NO_GYM_KEY
  assignment: Assignment;
}

export interface RecordHit {
  value: number; // kg (raw or effective, depending on the record set)
  weightKg: number; // raw logged weight of the set
  reps: number;
  date: string;
  workoutId: string;
  workoutTitle: string;
}

export interface RecordSet {
  bestWeight: RecordHit | null;
  bestE1rm: RecordHit | null;
  bestVolume: RecordHit | null; // weight x reps of a single set
}

export interface GymExerciseRecords {
  gymKey: string;
  templateId: string;
  equipment: EquipmentInfo;
  raw: RecordSet;
  effective: RecordSet;
  setCount: number;
  sessionCount: number;
  firstDate: string | null;
  lastDate: string | null;
}

export interface ExerciseSummary {
  templateId: string;
  title: string;
  equipment?: string;
  byGym: GymExerciseRecords[];
  /** What a gym-blind tracker shows: best over every gym, raw kg. */
  overall: RecordSet;
  overallGymKey: { bestWeight: string | null; bestE1rm: string | null; bestVolume: string | null };
  lastDate: string;
  /** Other Hevy exercises counted as this one. */
  joined: Array<{ templateId: string; title: string }>;
}

export function isWorkingSet(type: string, includeWarmups: boolean): boolean {
  return includeWarmups || type !== 'warmup';
}

/** Flatten workouts into weighted working sets with gym assignment. Sets without weight or reps are skipped. */
export function flattenSets(workouts: HevyWorkout[], config: Config, timeZone?: string): SetRow[] {
  const rows: SetRow[] = [];
  for (const w of workouts) {
    const assignment = assignWorkout(w, config, timeZone);
    const date = localDate(w.start_time, timeZone);
    for (const ex of w.exercises ?? []) {
      for (const s of ex.sets ?? []) {
        if (!isWorkingSet(s.type, config.includeWarmups)) continue;
        if (s.weight_kg == null || s.reps == null) continue;
        if (!(s.weight_kg > 0) || !(s.reps > 0)) continue;
        rows.push({
          workoutId: w.id,
          workoutTitle: w.title,
          startTime: w.start_time,
          date,
          templateId: config.merges[ex.exercise_template_id] ?? ex.exercise_template_id,
          sourceId: ex.exercise_template_id,
          exerciseTitle: ex.title,
          setIndex: s.index,
          type: s.type,
          weightKg: s.weight_kg,
          reps: s.reps,
          gymKey: assignment.gymId ?? NO_GYM_KEY,
          assignment,
        });
      }
    }
  }
  return rows;
}

function hit(row: SetRow, value: number): RecordHit {
  return { value, weightKg: row.weightKg, reps: row.reps, date: row.date, workoutId: row.workoutId, workoutTitle: row.workoutTitle };
}

const EPS = 1e-9;

/**
 * Better-than rules (ties): a larger value wins. On equal value the earlier set keeps the record
 * (a PR is the first time you did it), except best weight, where more reps at the same weight wins.
 */
function better(candidate: RecordHit, current: RecordHit | null, kind: 'weight' | 'e1rm' | 'volume'): boolean {
  if (!current) return true;
  if (candidate.value > current.value + EPS) return true;
  if (candidate.value < current.value - EPS) return false;
  if (kind === 'weight' && candidate.reps !== current.reps) return candidate.reps > current.reps;
  if (candidate.date !== current.date) return candidate.date < current.date;
  return false;
}

/** Records over a list of sets. factor scales weights (1 = raw). */
export function computeRecords(rows: SetRow[], factor = 1): RecordSet {
  const out: RecordSet = { bestWeight: null, bestE1rm: null, bestVolume: null };
  const sorted = [...rows].sort((a, b) => a.startTime.localeCompare(b.startTime) || a.setIndex - b.setIndex);
  for (const r of sorted) {
    const w = r.weightKg * factor;
    const h = hit(r, w);
    if (better(h, out.bestWeight, 'weight')) out.bestWeight = h;
    const e = estimate1RM(w, r.reps);
    if (e != null) {
      const he = hit(r, e);
      if (better(he, out.bestE1rm, 'e1rm')) out.bestE1rm = he;
    }
    const hv = hit(r, w * r.reps);
    if (better(hv, out.bestVolume, 'volume')) out.bestVolume = hv;
  }
  return out;
}

function recordGym(rows: SetRow[], target: RecordHit | null): string | null {
  if (!target) return null;
  const r = rows.find((x) => x.workoutId === target.workoutId && x.weightKg === target.weightKg && x.reps === target.reps);
  return r ? r.gymKey : null;
}

export function summarizeExercises(
  rows: SetRow[],
  config: Config,
  templates: Record<string, HevyExerciseTemplate> = {},
): ExerciseSummary[] {
  const byTemplate = new Map<string, SetRow[]>();
  for (const r of rows) {
    const list = byTemplate.get(r.templateId);
    if (list) list.push(r);
    else byTemplate.set(r.templateId, [r]);
  }
  const out: ExerciseSummary[] = [];
  for (const [templateId, list] of byTemplate) {
    const byGymRows = new Map<string, SetRow[]>();
    for (const r of list) {
      const g = byGymRows.get(r.gymKey);
      if (g) g.push(r);
      else byGymRows.set(r.gymKey, [r]);
    }
    const byGym: GymExerciseRecords[] = [];
    for (const [gymKey, gRows] of byGymRows) {
      const equipment = gymKey === NO_GYM_KEY ? { factor: 1, calibrated: false, machine: null, notes: null } : equipmentInfo(config, gymKey, templateId);
      const dates = gRows.map((r) => r.date).sort();
      byGym.push({
        gymKey,
        templateId,
        equipment,
        raw: computeRecords(gRows, 1),
        effective: computeRecords(gRows, equipment.factor),
        setCount: gRows.length,
        sessionCount: new Set(gRows.map((r) => r.workoutId)).size,
        firstDate: dates[0] ?? null,
        lastDate: dates[dates.length - 1] ?? null,
      });
    }
    byGym.sort((a, b) => (b.lastDate ?? '').localeCompare(a.lastDate ?? ''));
    const overall = computeRecords(list, 1);
    const lastDate = list.reduce((m, r) => (r.date > m ? r.date : m), '');
    const titles = new Map<string, string>();
    for (const r of [...list].sort((a, b) => a.startTime.localeCompare(b.startTime))) titles.set(r.sourceId, templates[r.sourceId]?.title ?? r.exerciseTitle);
    out.push({
      templateId,
      title: templates[templateId]?.title ?? titles.get(templateId) ?? [...titles.values()][0] ?? templateId,
      equipment: templates[templateId]?.equipment,
      byGym,
      overall,
      overallGymKey: {
        bestWeight: recordGym(list, overall.bestWeight),
        bestE1rm: recordGym(list, overall.bestE1rm),
        bestVolume: recordGym(list, overall.bestVolume),
      },
      lastDate,
      joined: [...titles].filter(([id]) => id !== templateId).map(([id, title]) => ({ templateId: id, title })),
    });
  }
  out.sort((a, b) => b.lastDate.localeCompare(a.lastDate) || a.title.localeCompare(b.title));
  return out;
}

/**
 * Two gyms' numbers can be compared only through effective load, and only when the user has
 * calibrated a factor for this exercise at both gyms. Same gym is always comparable.
 */
export function comparable(a: GymExerciseRecords, b: GymExerciseRecords): 'same' | 'effective' | 'no' {
  if (a.gymKey === b.gymKey) return 'same';
  if (a.gymKey === NO_GYM_KEY || b.gymKey === NO_GYM_KEY) return 'no';
  if (a.equipment.calibrated && b.equipment.calibrated) return 'effective';
  return 'no';
}

/** Best e1RM per session (one point per workout), for the history chart. */
export function sessionSeries(rows: SetRow[], templateId: string): Array<{ date: string; workoutId: string; gymKey: string; e1rm: number; topWeight: number; reps: number }> {
  const by = new Map<string, { date: string; workoutId: string; gymKey: string; e1rm: number; topWeight: number; reps: number }>();
  for (const r of rows) {
    if (r.templateId !== templateId) continue;
    const e = estimate1RM(r.weightKg, r.reps) ?? 0;
    const cur = by.get(r.workoutId);
    if (!cur || e > cur.e1rm) by.set(r.workoutId, { date: r.date, workoutId: r.workoutId, gymKey: r.gymKey, e1rm: e, topWeight: r.weightKg, reps: r.reps });
  }
  return [...by.values()].sort((a, b) => a.date.localeCompare(b.date));
}

export interface NewRecord {
  templateId: string;
  kind: 'weight' | 'e1rm';
  /** The set that beat the record. */
  weightKg: number;
  reps: number;
  value: number;
  before: number;
  /** Best of the same kind anywhere before this workout, when a single record for all gyms would hide this one. */
  hiddenBy: number | null;
}

/** Records one workout set at its own gym. The first session of an exercise at a gym is a start, not a record. */
export function recordsIn(rows: SetRow[], workoutId: string): { records: NewRecord[]; firsts: string[] } {
  const records: NewRecord[] = [];
  const firsts: string[] = [];
  const mine = rows.filter((r) => r.workoutId === workoutId);
  for (const templateId of new Set(mine.map((r) => r.templateId))) {
    const now = mine.filter((r) => r.templateId === templateId);
    const earlier = rows.filter((r) => r.templateId === templateId && r.startTime < now[0].startTime);
    const here = earlier.filter((r) => r.gymKey === now[0].gymKey);
    if (here.length === 0) {
      firsts.push(templateId);
      continue;
    }
    const a = computeRecords(now);
    const b = computeRecords(here);
    const all = computeRecords(earlier);
    const beats = (k: 'bestWeight' | 'bestE1rm') => a[k] != null && b[k] != null && a[k].value > b[k].value + EPS;
    const k = beats('bestWeight') ? 'bestWeight' : beats('bestE1rm') ? 'bestE1rm' : null;
    if (!k) continue;
    const hit = a[k]!;
    records.push({
      templateId,
      kind: k === 'bestWeight' ? 'weight' : 'e1rm',
      weightKg: hit.weightKg,
      reps: hit.reps,
      value: hit.value,
      before: b[k]!.value,
      hiddenBy: all[k]!.value > hit.value + EPS ? all[k]!.value : null,
    });
  }
  return { records, firsts };
}
