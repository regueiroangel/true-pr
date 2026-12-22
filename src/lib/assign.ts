import { NO_GYM, type Config, type DateRule, type Gym, type HevyWorkout } from './types';

/** Calendar date (YYYY-MM-DD) of an ISO timestamp in the given IANA time zone (default: the browser's). */
export function localDate(iso: string, timeZone?: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) throw new Error(`Invalid date: ${iso}`);
  // en-CA formats as YYYY-MM-DD.
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
}

export function ruleCovers(rule: Pick<DateRule, 'from' | 'to'>, date: string): boolean {
  if (rule.from && date < rule.from) return false;
  if (rule.to && date > rule.to) return false;
  return true;
}

/**
 * Overlapping rules: the rule that starts latest wins (a move to a new gym is usually entered as a
 * newer, open-ended rule); on equal starts, the most recently created rule wins.
 */
export function pickRule(rules: DateRule[], date: string): DateRule | null {
  let best: DateRule | null = null;
  for (const r of rules) {
    if (!ruleCovers(r, date)) continue;
    if (!best) {
      best = r;
      continue;
    }
    const a = r.from ?? '';
    const b = best.from ?? '';
    if (a > b || (a === b && r.createdAt > best.createdAt)) best = r;
  }
  return best;
}

/** "Basic-Fit Vigo" -> "basicfitvigo": how a gym name reads as a hashtag. */
export function normTag(s: string): string {
  return s
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, '');
}

/** Hashtags in a text, as written, without the #. Plain numbers ("#1") are not tags. */
export function hashtags(text: string | null | undefined): string[] {
  if (!text) return [];
  const out: string[] = [];
  for (const m of text.normalize('NFC').matchAll(/(?<![\p{L}\p{N}_#&/])#([\p{L}\p{N}_-]+)/gu)) if (/\p{L}/u.test(m[1])) out.push(m[1]);
  return out;
}

type Tagged = Pick<HevyWorkout, 'id' | 'start_time'> & Partial<Pick<HevyWorkout, 'title' | 'description' | 'routine_id'>>;

/** Tags of a workout: the description first, then the title. */
export function workoutTags(w: Tagged): string[] {
  return [...hashtags(w.description), ...hashtags(w.title)];
}

export function gymTags(g: Gym): string[] {
  return [g.name, ...(g.tags ?? [])].map(normTag).filter(Boolean);
}

export type AssignmentSource = 'override' | 'tag' | 'routine' | 'rule' | 'none';
export interface Assignment {
  gymId: string | null;
  source: AssignmentSource;
  ruleId?: string;
  /** The hashtag as written in Hevy. */
  tag?: string;
}

/**
 * Which gym a workout belongs to. The first signal that answers wins, most specific first:
 *   1. a choice made by hand in True PR,
 *   2. a gym hashtag written in Hevy (description or title),
 *   3. a routine always done at one gym,
 *   4. a date range. An open-ended one also covers workouts that do not exist yet.
 * Hevy's own gym tag is not in its API (docs/facts.md). If it is added, it goes between 1 and 2.
 */
export function assignWorkout(workout: Tagged, config: Pick<Config, 'rules' | 'overrides' | 'gyms'> & Partial<Pick<Config, 'routines'>>, timeZone?: string): Assignment {
  const gymIds = new Set(config.gyms.map((g) => g.id));
  const ov = config.overrides[workout.id];
  if (ov !== undefined) {
    if (ov === NO_GYM) return { gymId: null, source: 'override' };
    if (gymIds.has(ov)) return { gymId: ov, source: 'override' };
  }
  for (const tag of workoutTags(workout)) {
    const g = config.gyms.find((x) => gymTags(x).includes(normTag(tag)));
    if (g) return { gymId: g.id, source: 'tag', tag };
  }
  const date = localDate(workout.start_time, timeZone);
  if (workout.routine_id) {
    const r = config.routines?.find((x) => x.routineId === workout.routine_id && gymIds.has(x.gymId) && (!x.from || date >= x.from));
    if (r) return { gymId: r.gymId, source: 'routine' };
  }
  const rules = config.rules.filter((r) => gymIds.has(r.gymId));
  const rule = pickRule(rules, date);
  if (rule) return { gymId: rule.gymId, source: 'rule', ruleId: rule.id };
  return { gymId: null, source: 'none' };
}

/** Why a workout has its gym, for people. */
export function reason(a: Assignment): string {
  if (a.source === 'override') return 'Set by hand';
  if (a.source === 'tag') return `#${a.tag} in Hevy`;
  if (a.source === 'routine') return 'By routine';
  if (a.source === 'rule') return 'By date';
  return 'No gym yet';
}

/** Hashtags used in Hevy that match no gym yet, most used first. */
export function unknownTags(workouts: Tagged[], gyms: Gym[]): Array<{ tag: string; count: number }> {
  const known = new Set(gyms.flatMap(gymTags));
  const by = new Map<string, { tag: string; count: number }>();
  for (const w of workouts) {
    const seen = new Set<string>();
    for (const tag of workoutTags(w)) {
      const k = normTag(tag);
      if (known.has(k) || seen.has(k)) continue;
      seen.add(k);
      const cur = by.get(k);
      if (cur) cur.count++;
      else by.set(k, { tag, count: 1 });
    }
  }
  return [...by.values()].sort((a, b) => b.count - a.count);
}

export interface RoutineUse {
  routineId: string;
  /** Title of its latest workout: True PR does not ask for permission to read routines. */
  title: string;
  count: number;
  lastDate: string;
}

/** Routines seen in the history, last used first. Expects workouts newest first, as the cache keeps them. */
export function routinesUsed(workouts: HevyWorkout[], timeZone?: string): RoutineUse[] {
  const by = new Map<string, RoutineUse>();
  for (const w of workouts) {
    if (!w.routine_id) continue;
    const cur = by.get(w.routine_id);
    if (cur) cur.count++;
    else by.set(w.routine_id, { routineId: w.routine_id, title: w.title, count: 1, lastDate: localDate(w.start_time, timeZone) });
  }
  return [...by.values()];
}

export interface RuleOverlap {
  a: DateRule;
  b: DateRule;
}

/** Pairs of rules for different gyms whose ranges intersect (shown as a warning in the UI). */
export function findOverlaps(rules: DateRule[]): RuleOverlap[] {
  const out: RuleOverlap[] = [];
  for (let i = 0; i < rules.length; i++) {
    for (let j = i + 1; j < rules.length; j++) {
      const a = rules[i];
      const b = rules[j];
      if (a.gymId === b.gymId) continue;
      const start = [a.from ?? '', b.from ?? ''].sort()[1];
      const aEnd = a.to ?? '9999-12-31';
      const bEnd = b.to ?? '9999-12-31';
      const end = aEnd < bEnd ? aEnd : bEnd;
      if (start <= end) out.push({ a, b });
    }
  }
  return out;
}
