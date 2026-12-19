import { sessionSeries, type SetRow } from './records';

export interface ChangeSuggestion {
  /** First session date after the drop (YYYY-MM-DD): a likely first day at the new gym. */
  date: string;
  /** Exercises whose best e1RM fell by at least `threshold` between consecutive sessions. */
  exercises: Array<{ templateId: string; title: string; before: number; after: number; beforeDate: string }>;
}

/**
 * Looks for dates where several exercises drop sharply at once. A real loss of strength is
 * gradual and spread across lifts; a drop of 35%+ in many lifts on the same day usually means
 * different equipment. Suggestion only: the user decides.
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
      if (before > 0 && after < before * (1 - threshold)) drops.push({ date: s[i].date, templateId, before, after, beforeDate: s[i - 1].date });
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
