import { sessionSeries, type SetRow } from './records';
import { normTag } from './assign';
import { prevDay } from './setup';
import { median } from './stats';
import type { Config, HevyExerciseTemplate } from './types';

export interface ChangeSuggestion {
  /** First session date after the change (YYYY-MM-DD): a likely first day at the new gym. */
  date: string;
  /** Machine exercises whose best e1RM jumped between two sessions, down or up, and stayed there. */
  exercises: Array<{ templateId: string; title: string; before: number; after: number; beforeDate: string }>;
  /** Free weights over the same days, when they held: the person did not change, the machines did. */
  steady: Array<{ templateId: string; title: string; change: number }>;
}

/** -1 for a lasting drop at session i, 1 for a lasting rise, 0 for neither. */
function shift(e1rm: number[], i: number, threshold: number): -1 | 0 | 1 {
  const before = median(e1rm.slice(Math.max(0, i - 3), i));
  const after = median(e1rm.slice(i, i + 3));
  const low = 1 - threshold;
  if (e1rm[i] < e1rm[i - 1] * low && after < before * low) return -1;
  if (e1rm[i] * low > e1rm[i - 1] && after * low > before) return 1;
  return 0;
}

/**
 * Looks for dates where several machine exercises change sharply at once. Strength moves slowly and
 * one lift at a time; a jump of 35% in many machines on the same day usually means other machines.
 * The change must last (median of up to three sessions on each side), so one visit to another gym or one
 * light day is not a change. Free weights never count as evidence of a move, only as a check on it.
 * Suggestion only: the user decides.
 */
export function suggestEquipmentChanges(rows: SetRow[], threshold = 0.35, windowDays = 21, minExercises = 2): ChangeSuggestion[] {
  const titles = new Map<string, string>();
  const free = new Set<string>();
  for (const r of rows) {
    titles.set(r.templateId, r.exerciseTitle);
    free.add(r.templateId);
  }
  for (const r of rows) if (!r.anywhere) free.delete(r.templateId);
  const series = new Map([...titles.keys()].map((id) => [id, sessionSeries(rows, id)]));
  const jumps: Array<{ date: string; templateId: string; before: number; after: number; beforeDate: string }> = [];
  for (const [templateId, s] of series) {
    if (free.has(templateId)) continue;
    const v = s.map((x) => x.e1rm);
    for (let i = 1; i < s.length; i++) {
      if (v[i - 1] > 0 && shift(v, i, threshold) !== 0) jumps.push({ date: s[i].date, templateId, before: v[i - 1], after: v[i], beforeDate: s[i - 1].date });
    }
  }
  jumps.sort((a, b) => a.date.localeCompare(b.date));
  const out: ChangeSuggestion[] = [];
  let i = 0;
  while (i < jumps.length) {
    const start = Date.parse(jumps[i].date);
    const cluster = jumps.slice(i).filter((d) => Date.parse(d.date) - start <= windowDays * 86_400_000);
    const perExercise = new Map<string, (typeof jumps)[number]>();
    for (const d of cluster) if (!perExercise.has(d.templateId)) perExercise.set(d.templateId, d);
    if (perExercise.size < minExercises) {
      i++;
      continue;
    }
    const date = jumps[i].date;
    const steady: ChangeSuggestion['steady'] = [];
    for (const id of free) {
      const s = series.get(id)!;
      const before = s.filter((p) => p.date < date).slice(-3);
      const after = s.filter((p) => p.date >= date).slice(0, 3);
      if (before.length < 2 || after.length < 2) continue;
      const change = median(after.map((p) => p.e1rm)) / median(before.map((p) => p.e1rm)) - 1;
      if (Math.abs(change) <= 0.12) steady.push({ templateId: id, title: titles.get(id)!, change });
    }
    out.push({
      date,
      exercises: [...perExercise.values()].map((d) => ({ templateId: d.templateId, title: titles.get(d.templateId)!, before: d.before, after: d.after, beforeDate: d.beforeDate })),
      steady,
    });
    i += cluster.length;
  }
  return out.sort((a, b) => b.exercises.length - a.exercises.length || b.date.localeCompare(a.date));
}

/** Suggestions still to answer: no date range starts or ends at that change, and the user has not said no. */
export function openSuggestions(all: ChangeSuggestion[], config: Pick<Config, 'rules' | 'ignored'>): ChangeSuggestion[] {
  return all.filter((s) => {
    if (config.ignored.includes(s.date)) return false;
    // Any range that starts or ends between the last session before the change and the change describes it.
    const last = s.exercises.reduce((m, e) => (e.beforeDate > m ? e.beforeDate : m), '');
    const from = last < s.date ? last : prevDay(s.date);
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
