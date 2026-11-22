import { describe, expect, it } from '@jest/globals';

import { mixRecents, pastMeals } from './recents';

const food = (id: string, last_logged_at: string | null) => ({ id, last_logged_at });
const meal = (id: string, eaten_at: string, items = 2) => ({
  id,
  eaten_at,
  meal_items: Array.from({ length: items }, (_, i) => ({ id: `${id}-${i}` })),
});

describe('pastMeals', () => {
  it('keeps meals of two or more items and drops one-item logs', () => {
    const meals = [meal('a', '2026-11-20T08:00:00+00:00', 1), meal('b', '2026-11-20T12:00:00+00:00', 2)];
    expect(pastMeals(meals).map((m) => m.id)).toEqual(['b']);
  });
});

describe('mixRecents', () => {
  it('interleaves foods and meals, most recent first', () => {
    const foods = [food('apple', '2026-11-20T15:00:00+00:00'), food('popcorn', '2026-11-19T20:00:00+00:00')];
    const meals = [meal('lunch', '2026-11-20T12:00:00+00:00'), meal('dinner', '2026-11-18T19:00:00+00:00')];
    expect(mixRecents(foods, meals).map((row) => (row.kind === 'food' ? row.food.id : row.meal.id))).toEqual([
      'apple',
      'lunch',
      'popcorn',
      'dinner',
    ]);
  });

  it('compares instants, not strings, across fraction lengths', () => {
    const foods = [food('apple', '2026-11-20T12:00:00.5+00:00')];
    const meals = [meal('lunch', '2026-11-20T12:00:00.25+00:00')];
    expect(mixRecents(foods, meals).map((row) => row.kind)).toEqual(['food', 'meal']);
  });

  it('puts foods never logged after everything logged, in their original order', () => {
    const foods = [food('new-a', null), food('apple', '2026-11-19T10:00:00+00:00'), food('new-b', null)];
    const meals = [meal('lunch', '2026-11-18T12:00:00+00:00')];
    expect(mixRecents(foods, meals).map((row) => (row.kind === 'food' ? row.food.id : row.meal.id))).toEqual([
      'apple',
      'lunch',
      'new-a',
      'new-b',
    ]);
  });

  it('handles empty lists', () => {
    expect(mixRecents([], [])).toEqual([]);
  });
});
