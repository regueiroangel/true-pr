import type { HevyExerciseTemplate } from './types';

/**
 * What the logged kilograms mean, from Hevy's exercise type and equipment:
 *  - machine: stacks, pulleys and levers differ, so the number only counts at that gym;
 *  - free: a barbell or a dumbbell weighs the same everywhere, so the number counts at every gym;
 *  - added: weight hung from the body (weighted pull-up). Same everywhere, but it is not the whole load,
 *    so it gives no estimated 1RM;
 *  - assisted: the weight helps, so more is easier. It cannot be a record.
 * When in doubt it is a machine: that never claims two numbers are equal when they are not.
 */
export type LoadKind = 'machine' | 'free' | 'added' | 'assisted';

export function loadKind(template: Pick<HevyExerciseTemplate, 'type' | 'equipment' | 'title'> | undefined, title = ''): LoadKind {
  const name = template?.title ?? title;
  const type = template?.type ?? '';
  if (/assist/i.test(type) || (!template && /\bassisted\b/i.test(name))) return 'assisted';
  if (/bodyweight/i.test(type)) return 'added';
  if (/smith|machine|cable|lever/i.test(name)) return 'machine';
  if (/^(barbell|dumbbell|kettlebell)$/.test(template?.equipment ?? '')) return 'free';
  if (!template && /\((barbell|dumbbell|kettlebell)\)/i.test(name)) return 'free';
  return 'machine';
}
