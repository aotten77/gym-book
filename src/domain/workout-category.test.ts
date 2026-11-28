import { describe, expect, it } from 'vitest';
import {
  describeWorkoutCategory,
  normalizeWorkoutCategory,
  resolveWorkoutCategory,
  weekBlockOf,
} from '@/domain/workout-category';

describe('Art des Workouts', () => {
  it('schreibt Kraft nie, jede andere Art schon', () => {
    expect(normalizeWorkoutCategory('strength')).toBeUndefined();
    expect(normalizeWorkoutCategory('mobility')).toBe('mobility');
    expect(normalizeWorkoutCategory('yoga')).toBe('yoga');
    expect(normalizeWorkoutCategory('faszien')).toBe('faszien');
    expect(normalizeWorkoutCategory('dehnen')).toBe('dehnen');
    expect(normalizeWorkoutCategory('stairmaster')).toBe('stairmaster');
    expect(normalizeWorkoutCategory(null)).toBeUndefined();
    expect(normalizeWorkoutCategory(undefined)).toBeUndefined();
  });

  it('liest ein fehlendes Feld als Kraft', () => {
    expect(resolveWorkoutCategory(undefined)).toBe('strength');
    expect(resolveWorkoutCategory('mobility')).toBe('mobility');
    expect(resolveWorkoutCategory('yoga')).toBe('yoga');
    expect(resolveWorkoutCategory('faszien')).toBe('faszien');
  });

  it('beschreibt die Art für die Anzeige', () => {
    expect(describeWorkoutCategory('mobility')).toBe('Mobility');
    expect(describeWorkoutCategory('yoga')).toBe('Yoga');
    expect(describeWorkoutCategory('faszien')).toBe('Faszien');
    expect(describeWorkoutCategory('dehnen')).toBe('Dehnen');
    expect(describeWorkoutCategory('stairmaster')).toBe('Stairmaster');
    expect(describeWorkoutCategory(undefined)).toBe('Kraft');
    expect(describeWorkoutCategory('strength')).toBe('Kraft');
  });

  it('ordnet jede Art einem Block der Wochenrechnung zu', () => {
    expect(weekBlockOf(undefined)).toBe('strength');
    expect(weekBlockOf('strength')).toBe('strength');
    expect(weekBlockOf('mobility')).toBe('mobility');
    expect(weekBlockOf('yoga')).toBe('mobility');
    expect(weekBlockOf('faszien')).toBe('mobility');
    expect(weekBlockOf('dehnen')).toBe('mobility');
    expect(weekBlockOf('stairmaster')).toBe('stairmaster');
  });
});
