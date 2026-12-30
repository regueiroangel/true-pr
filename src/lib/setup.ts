import { assignWorkout, localDate, normTag, pickRule } from './assign';
import { newId, nextGymColor } from './ids';
import type { Config, DateRule, Gym, HevyWorkout } from './types';

/** Changes to the setup that need one tap. All return a new config. */

export function addDays(ymd: string, days: number): string {
  const d = new Date(`${ymd}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
export const prevDay = (ymd: string): string => addDays(ymd, -1);
export const nextDay = (ymd: string): string => addDays(ymd, 1);

/** The gym with this name (accents, case and spaces ignored), created if it does not exist. */
export function ensureGym(c: Config, name: string, color = nextGymColor(c.gyms.map((g) => g.color))): { config: Config; gym: Gym } {
  const existing = c.gyms.find((g) => g.name === name.trim()) ?? c.gyms.find((g) => normTag(g.name) === normTag(name));
  if (existing) return { config: c, gym: existing };
  const gym: Gym = { id: newId('gym'), name: name.trim(), color };
  return { config: { ...c, gyms: [...c.gyms, gym] }, gym };
}

const rule = (gymId: string, from: string | null, to: string | null, createdAt: number): DateRule => ({ id: newId('rule'), gymId, from, to, createdAt });

/** One gym for every workout, past and future. */
export function oneGym(c: Config, name: string, now = Date.now()): Config {
  const { config, gym } = ensureGym(c, name);
  return { ...config, rules: [...config.rules, rule(gym.id, null, null, now)] };
}

/** A gym and the last day there (YYYY-MM-DD). The gym of today has no last day: what it says is not used. */
export interface Stay {
  name: string;
  until: string;
  /** First day there, when it is not the day after the gym before: a stretch in between has no name. See `settle`. */
  from?: string;
  /** The colour it was shown in, so a gym is saved as the person saw it. */
  color?: string;
}

/** The rows with a name. The first row is the gym of today, so it stays even when empty. */
const named = (stays: Stay[]): Stay[] => stays.filter((s, i) => i === 0 || normTag(s.name));

export type HistoryProblem = { kind: 'now' } | { kind: 'date'; name: string } | { kind: 'same'; name: string } | { kind: 'order'; name: string; after: string };

/** What is missing before a list of gyms, latest first, can be saved. */
export function historyProblem(stays: Stay[]): HistoryProblem | null {
  const list = named(stays);
  if (!normTag(list[0]?.name ?? '')) return { kind: 'now' };
  for (let i = 1; i < list.length; i++) {
    const { name, until } = list[i];
    if (normTag(name) === normTag(list[i - 1].name) && !list[i - 1].from) return { kind: 'same', name };
    if (!until) return { kind: 'date', name };
    if (i > 1 && until >= list[i - 1].until) return { kind: 'order', name, after: list[i - 1].name };
  }
  return null;
}

/**
 * Rows as someone left them, latest first, made ready to save. The same gym on both sides of a day is one stay: there
 * was no move. A row with a last day but no name keeps its days without a gym, so the gym after it starts the day after.
 */
export function settle(stays: Stay[]): Stay[] {
  const out: Stay[] = [];
  for (const s of stays) {
    const later = out[out.length - 1];
    if (!later || !normTag(s.name) || normTag(s.name) !== normTag(later.name)) out.push(s);
  }
  return out.map((s, i) => {
    const before = out[i + 1];
    return normTag(s.name) && before?.until && !normTag(before.name) ? { ...s, from: nextDay(before.until) } : s;
  });
}

/**
 * First day at the oldest gym named, or null for everything before. When True PR found an earlier move, that gym
 * starts there and what is before stays without a gym: someone was elsewhere, and did not say where.
 * `earlier`: last days before the moves found beyond the rows. A single gym means there was never a move.
 */
export function firstDay(stays: Stay[], earlier: string[] = []): string | null {
  const last = stays.findLastIndex((s) => normTag(s.name));
  if (last < 1) return null;
  const ends = [...stays.slice(last + 1).map((s) => s.until), ...earlier].filter((d) => d && d < stays[last].until).sort();
  return ends.length ? nextDay(ends[ends.length - 1]) : null;
}

/** The gyms someone has trained at, latest first. Each starts the day after the one before it ended. */
export function gymHistory(c: Config, stays: Stay[], earlier: string[] = [], now = Date.now()): Config {
  let next = c;
  let from = firstDay(stays, earlier);
  const list = named(stays);
  for (let i = list.length - 1; i >= 0; i--) {
    const { config, gym } = ensureGym(next, list[i].name, list[i].color);
    const to = i === 0 ? null : list[i].until;
    next = { ...config, rules: [...config.rules, rule(gym.id, list[i].from ?? from, to, now)] };
    if (to) from = nextDay(to);
  }
  return next;
}

/**
 * "`before` until the day before, `after` from `date` on", for the stretch around that day only: other moves,
 * earlier or later, stay as they are.
 */
export function splitAt(c: Config, date: string, before: string, after: string, now = Date.now()): Config {
  const a = ensureGym(c, before);
  const b = ensureGym(a.config, after);
  const { rules } = b.config;
  const eve = prevDay(date);
  const old = pickRule(rules, eve);
  const cur = pickRule(rules, date);
  if (old && cur && old !== cur) {
    // The ranges already change here: only the names are new.
    return { ...b.config, rules: rules.map((r) => (r === old ? { ...r, gymId: a.gym.id } : r === cur ? { ...r, gymId: b.gym.id } : r)) };
  }
  const ends = rules.map((r) => r.to).filter((d): d is string => d != null && d < date).sort();
  const starts = rules.map((r) => r.from).filter((d): d is string => d != null && d > date).sort();
  const from = old ? old.from : ends.length ? nextDay(ends[ends.length - 1]) : null;
  const to = cur ? cur.to : starts.length ? prevDay(starts[0]) : null;
  return { ...b.config, rules: [...rules.filter((r) => r !== old && r !== cur), rule(a.gym.id, from, eve, now), rule(b.gym.id, date, to, now + 1)] };
}

/** The gym that new workouts get by date. */
export function currentGym(c: Pick<Config, 'rules' | 'gyms'>, today: string): Gym | null {
  const r = pickRule(c.rules.filter((x) => c.gyms.some((g) => g.id === x.gymId)), today);
  return c.gyms.find((g) => g.id === r?.gymId) ?? null;
}

/** "I train here now": ends the open ranges the day before. With no ranges yet, the gym gets the whole history. */
export function trainHereNow(c: Config, gymId: string, today: string, now = Date.now()): Config {
  if (c.rules.length === 0) return { ...c, rules: [rule(gymId, null, null, now)] };
  return trainHereFrom(c, gymId, today, now);
}

/** Start training at `gymId` from `fromDate` onward without claiming earlier history when no date rules exist yet. */
export function trainHereFrom(c: Config, gymId: string, fromDate: string, now = Date.now()): Config {
  const rules = c.rules
    // A range that covers fromDate and starts on fromDate was a change made for that day: replace it.
    .filter((r) => !(r.from === fromDate && (r.to === null || r.to >= fromDate)))
    .map((r) => ((r.from === null || r.from < fromDate) && (r.to === null || r.to >= fromDate) ? { ...r, to: prevDay(fromDate) } : r));
  return { ...c, rules: [...rules, rule(gymId, fromDate, null, now)] };
}

/**
 * Move the date boundary between two adjacent gyms (`fromGymId` before, `toGymId` from `newStart` on).
 * Updates the existing pair of touching rules; refuses any move that would invert either range.
 */
export function moveBoundary(c: Config, fromGymId: string, toGymId: string, oldStart: string, newStart: string, now = Date.now()): Config {
  const oldEve = prevDay(oldStart);
  const newEve = prevDay(newStart);
  const beforeRule = c.rules.find((r) => r.gymId === fromGymId && r.to === oldEve) ?? pickRule(c.rules.filter((r) => r.gymId === fromGymId), oldEve);
  const afterRule = c.rules.find((r) => r.gymId === toGymId && r.from === oldStart) ?? pickRule(c.rules.filter((r) => r.gymId === toGymId), oldStart);
  if (beforeRule && afterRule && beforeRule !== afterRule) {
    if ((beforeRule.from != null && newEve < beforeRule.from) || (afterRule.to != null && newStart > afterRule.to)) return c;
    return {
      ...c,
      rules: c.rules.map((r) => (r === beforeRule ? { ...r, to: newEve } : r === afterRule ? { ...r, from: newStart } : r)),
    };
  }
  const fromGym = c.gyms.find((g) => g.id === fromGymId);
  const toGym = c.gyms.find((g) => g.id === toGymId);
  if (!fromGym || !toGym) return c;
  return splitAt(c, newStart, fromGym.name, toGym.name, now);
}

/** Assign a short visit (one or a few workouts) to a gym via per-workout overrides. */
export function assignVisit(c: Config, workoutIds: string[], gymId: string): Config {
  const overrides = { ...c.overrides };
  for (const id of workoutIds) overrides[id] = gymId;
  return { ...c, overrides };
}

/**
 * When a user answers a suggestion for workouts assigned by a routine or hashtag (which outrank date rules),
 * override those workouts inside [fromDate, toDate] so the user's answer takes effect immediately.
 */
export function overridePrecedence(
  c: Config,
  workouts: Array<Pick<HevyWorkout, 'id' | 'start_time' | 'title' | 'description' | 'routine_id'>>,
  fromDate: string,
  toDate: string | null,
  targetGymId: string,
  timeZone?: string,
): Config {
  let overrides: Record<string, string> | null = null;
  for (const w of workouts) {
    const d = localDate(w.start_time, timeZone);
    if (d < fromDate || (toDate !== null && d > toDate)) continue;
    const a = assignWorkout(w, c, timeZone);
    if ((a.source === 'routine' || a.source === 'tag') && a.gymId !== targetGymId) {
      if (!overrides) overrides = { ...c.overrides };
      overrides[w.id] = targetGymId;
    }
  }
  return overrides ? { ...c, overrides } : c;
}

export function removeGym(c: Config, id: string): Config {
  return {
    ...c,
    gyms: c.gyms.filter((x) => x.id !== id),
    rules: c.rules.filter((r) => r.gymId !== id),
    routines: c.routines.filter((r) => r.gymId !== id),
    equipment: c.equipment.filter((x) => x.gymId !== id),
    overrides: Object.fromEntries(Object.entries(c.overrides).filter(([, v]) => v !== id)),
  };
}

/** Count `from` as `into`, and everything already joined to `from` too. */
export function mergeExercise(c: Config, from: string, into: string): Config {
  const target = c.merges[into] ?? into;
  if (target === from) return c;
  const merges = Object.fromEntries(Object.entries(c.merges).map(([k, v]) => [k, v === from ? target : v]));
  delete merges[target];
  return { ...c, merges: { ...merges, [from]: target } };
}

/** Keep an exercise on its own, and do not suggest joining it again. */
export function keepSeparate(c: Config, id: string): Config {
  return { ...c, merges: { ...c.merges, [id]: id } };
}
