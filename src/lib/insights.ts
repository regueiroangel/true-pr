import { sessionSeries, type SetRow } from './records';
import { normTag } from './assign';
import type { Config, HevyExerciseTemplate } from './types';

function median(v: number[]): number {
  const s = [...v].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

function lasts(e1rm: number[], i: number, threshold: number): boolean {
  return median(e1rm.slice(i, i + 3)) < median(e1rm.slice(Math.max(0, i - 3), i)) * (1 - threshold);
}

export interface ChangeSuggestion {
  /** First session date after the drop (YYYY-MM-DD): a likely first day at the new gym. */
  date: string;
  /** Exercises whose best e1RM fell by at least `threshold` between consecutive sessions. */
  exercises: Array<{ templateId: string; title: string; before: number; after: number; beforeDate: string }>;
}

/**
 * Looks for dates where several exercises drop sharply at once. A real loss of strength is
 * gradual and spread across lifts; a drop of 35%+ in many lifts on the same day usually means
 * different equipment. The drop must last (median of up to three sessions on each side), so one
 * visit to another gym or one light day is not a change. Suggestion only: the user decides.
 */
export function suggestEquipmentChanges(rows: SetRow[], threshold = 0.35, windowDays = 21, minExercises = 2): ChangeSuggestion[] {
  const titles = new Map<string, string>();
  for (const r of rows) titles.set(r.templateId, r.exerciseTitle);
  const drops: Array<{ date: string; templateId: string; before: number; after: number; beforeDate: string }> = [];
  for (const templateId of titles.keys()) {
    const s = sessionSeries(rows, templateId);
    for (let i = 1; i < s.length; i++) {
      const before = s[i - 1].e1rm;
      const after = s[i].e1rm;
      if (before > 0 && after < before * (1 - threshold) && lasts(s.map((x) => x.e1rm), i, threshold)) drops.push({ date: s[i].date, templateId, before, after, beforeDate: s[i - 1].date });
    }
  }
  drops.sort((a, b) => a.date.localeCompare(b.date));
  const out: ChangeSuggestion[] = [];
  const dayMs = 86_400_000;
  let i = 0;
  while (i < drops.length) {
    const start = Date.parse(drops[i].date);
    const cluster = drops.filter((d) => {
      const t = Date.parse(d.date);
      return t >= start && t - start <= windowDays * dayMs;
    });
    const perExercise = new Map<string, (typeof drops)[number]>();
    for (const d of cluster) if (!perExercise.has(d.templateId)) perExercise.set(d.templateId, d);
    if (perExercise.size >= minExercises) {
      out.push({
        date: drops[i].date,
        exercises: [...perExercise.values()].map((d) => ({ templateId: d.templateId, title: titles.get(d.templateId) ?? d.templateId, before: d.before, after: d.after, beforeDate: d.beforeDate })),
      });
      i += cluster.length;
    } else {
      i++;
    }
  }
  return out.sort((a, b) => b.exercises.length - a.exercises.length || b.date.localeCompare(a.date));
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
