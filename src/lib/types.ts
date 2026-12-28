/** Shapes from the Hevy public API (docs/hevy-openapi.json, fetched 2026-12-19). Only fields True PR uses. */
export type SetType = 'normal' | 'warmup' | 'dropset' | 'failure' | string;

export interface HevySet {
  index: number;
  type: SetType;
  weight_kg: number | null;
  reps: number | null;
  distance_meters?: number | null;
  duration_seconds?: number | null;
  rpe?: number | null;
  custom_metric?: number | null;
}

export interface HevyExercise {
  index: number;
  title: string;
  exercise_template_id: string;
  superset_id?: number | null;
  sets: HevySet[];
}

export interface HevyWorkout {
  id: string;
  title: string;
  description?: string | null;
  routine_id?: string | null;
  start_time: string;
  end_time: string;
  updated_at?: string;
  created_at?: string;
  exercises: HevyExercise[];
}

export interface HevyExerciseTemplate {
  id: string;
  title: string;
  type: string;
  primary_muscle_group?: string;
  secondary_muscle_groups?: string[];
  equipment?: string;
  is_custom?: boolean;
}

export interface WorkoutsPage {
  page: number;
  page_count: number;
  workouts: HevyWorkout[];
}

export interface WorkoutEventsPage {
  page: number;
  page_count: number;
  events: Array<{ type: 'updated'; workout: HevyWorkout } | { type: 'deleted'; id: string; deleted_at?: string }>;
}

export interface TemplatesPage {
  page: number;
  page_count: number;
  exercise_templates: HevyExerciseTemplate[];
}

/** True PR's own configuration: lives only in the browser (localStorage). */
export interface Gym {
  id: string;
  name: string;
  notes?: string;
  color: string;
  /** Extra hashtags for this gym, besides the one made from its name. */
  tags?: string[];
}

/** Equipment for one exercise template at one gym. Absent entry = factor 1.0, uncalibrated. */
export interface EquipmentEntry {
  gymId: string;
  templateId: string;
  machine: string;
  /** Effective load factor: effective kg = logged kg x factor. Free number chosen by the user. */
  factor: number;
  /** Read from the user's sessions around a move instead of typed. */
  estimated?: boolean;
  notes?: string;
}

/** Workouts whose local date falls in [from, to] (inclusive, YYYY-MM-DD; null = open-ended) belong to gymId. */
export interface DateRule {
  id: string;
  gymId: string;
  from: string | null;
  to: string | null;
  createdAt: number;
}

/** A Hevy routine that is always done at one gym, from a date on (null = always). */
export interface RoutineRule {
  routineId: string;
  gymId: string;
  from: string | null;
}

export const NO_GYM = '__none__';

export interface Config {
  version: 1;
  gyms: Gym[];
  equipment: EquipmentEntry[];
  rules: DateRule[];
  routines: RoutineRule[];
  /** Duplicate exercise -> exercise it counts as. An exercise mapped to itself was reviewed and stays separate. */
  merges: Record<string, string>;
  /** workoutId -> gymId, or NO_GYM to force "no gym" for that workout. */
  overrides: Record<string, string>;
  /** Days (YYYY-MM-DD) of possible moves the user said were not one. */
  ignored: string[];
  unit: 'kg' | 'lbs';
  includeWarmups: boolean;
}

export const emptyConfig = (): Config => ({
  version: 1,
  gyms: [],
  equipment: [],
  rules: [],
  routines: [],
  merges: {},
  overrides: {},
  ignored: [],
  unit: 'kg',
  includeWarmups: false,
});
