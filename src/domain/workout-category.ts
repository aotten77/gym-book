/**
 * Die Art eines Workouts: Kraft, Mobility, Yoga, Faszien, Dehnen oder Stairmaster.
 *
 * Sie trennt nur die Wochenrechnung (Kraftvolumen gegen Einheiten) und
 * bestimmt das Icon; die Materialisierung und alles andere im Training kennt
 * sie nicht. Mobility, Yoga, Faszien und Dehnen zählen in der Wochenrechnung
 * gleich: als Einheiten mit Dauer im Block Mobility, nie als Kraftvolumen.
 * Stairmaster zählt genauso, aber in einem eigenen Block - es ist Ausdauer,
 * keine Beweglichkeit.
 *
 * Additiv wie `tracksHeight`: ein fehlendes Feld heißt Kraft, und Kraft wird
 * nie geschrieben - "Kraft" hat genau eine Schreibweise, nämlich keine.
 */
export const WORKOUT_CATEGORIES = ['strength', 'mobility', 'yoga', 'faszien', 'dehnen', 'stairmaster'] as const;

export type WorkoutCategory = (typeof WORKOUT_CATEGORIES)[number];

/** Die Arten, die tatsächlich gespeichert werden - alles außer Kraft. */
export type StoredWorkoutCategory = Exclude<WorkoutCategory, 'strength'>;

type WorkoutCategoryLabel = 'Kraft' | 'Mobility' | 'Yoga' | 'Faszien' | 'Dehnen' | 'Stairmaster';

const CATEGORY_LABELS: Record<WorkoutCategory, WorkoutCategoryLabel> = {
  strength: 'Kraft',
  mobility: 'Mobility',
  yoga: 'Yoga',
  faszien: 'Faszien',
  dehnen: 'Dehnen',
  stairmaster: 'Stairmaster',
};

/** Der Block der Wochenrechnung, in dem eine Art zählt. */
export type WeekBlock = 'strength' | 'mobility' | 'stairmaster';

const WEEK_BLOCKS: Record<WorkoutCategory, WeekBlock> = {
  strength: 'strength',
  mobility: 'mobility',
  yoga: 'mobility',
  faszien: 'mobility',
  dehnen: 'mobility',
  stairmaster: 'stairmaster',
};

function isStoredWorkoutCategory(value: unknown): value is StoredWorkoutCategory {
  return value !== 'strength' && (WORKOUT_CATEGORIES as readonly unknown[]).includes(value);
}

export function normalizeWorkoutCategory(value?: WorkoutCategory | null): StoredWorkoutCategory | undefined {
  return isStoredWorkoutCategory(value) ? value : undefined;
}

export function resolveWorkoutCategory(value?: WorkoutCategory): WorkoutCategory {
  return normalizeWorkoutCategory(value) ?? 'strength';
}

export function describeWorkoutCategory(value?: WorkoutCategory): WorkoutCategoryLabel {
  return CATEGORY_LABELS[resolveWorkoutCategory(value)];
}

/**
 * Wohin eine Art in der Woche zählt - die eine Zuordnung, die Wochenrechnung
 * und Wochen-Sheet teilen. Ein fehlendes Feld ist Kraft.
 */
export function weekBlockOf(category?: WorkoutCategory): WeekBlock {
  return WEEK_BLOCKS[resolveWorkoutCategory(category)];
}
