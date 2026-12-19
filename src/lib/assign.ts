import { NO_GYM, type Config, type DateRule } from './types';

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

export type AssignmentSource = 'override' | 'rule' | 'none';
export interface Assignment {
  gymId: string | null;
  source: AssignmentSource;
  ruleId?: string;
}

export function assignWorkout(
  workout: { id: string; start_time: string },
  config: Pick<Config, 'rules' | 'overrides' | 'gyms'>,
  timeZone?: string,
): Assignment {
  const gymIds = new Set(config.gyms.map((g) => g.id));
  const ov = config.overrides[workout.id];
  if (ov !== undefined) {
    if (ov === NO_GYM) return { gymId: null, source: 'override' };
    if (gymIds.has(ov)) return { gymId: ov, source: 'override' };
  }
  const date = localDate(workout.start_time, timeZone);
  const rules = config.rules.filter((r) => gymIds.has(r.gymId));
  const rule = pickRule(rules, date);
  if (rule) return { gymId: rule.gymId, source: 'rule', ruleId: rule.id };
  return { gymId: null, source: 'none' };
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
