import { describe, expect, it } from '@jest/globals';

import { latestByName, matchByName, mixRecents, pastMeals } from './recents';

const food = (id: string, last_logged_at: string | null) => ({ id, last_logged_at });
const estimate = (name: string, created_at: string) => ({ name, created_at });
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
    expect(mixRecents([], [], [])).toEqual([]);
  });

  it('mixes estimated items in by when they were logged', () => {
    const foods = [food('popcorn', '2026-11-19T20:00:00+00:00'), food('new-a', null)];
    const meals = [meal('lunch', '2026-11-20T12:00:00+00:00')];
    const estimates = [estimate('Apple', '2026-11-20T15:00:00+00:00'), estimate('Curry', '2026-11-18T19:00:00+00:00')];
    const ids = mixRecents(foods, meals, estimates).map((row) =>
      row.kind === 'food' ? row.food.id : row.kind === 'meal' ? row.meal.id : row.item.name,
    );
    expect(ids).toEqual(['Apple', 'lunch', 'popcorn', 'Curry', 'new-a']);
  });
});

describe('latestByName', () => {
  it('keeps the newest item of each name, ignoring case and spaces around it', () => {
    const items = [
      { ...estimate('apple', '2026-11-19T08:00:00+00:00'), kcal: 80 },
      { ...estimate(' Apple ', '2026-11-20T08:00:00+00:00'), kcal: 95 },
      { ...estimate('Curry', '2026-11-18T19:00:00+00:00'), kcal: 600 },
      { ...estimate('APPLE', '2026-11-17T08:00:00+00:00'), kcal: 70 },
    ];
    expect(latestByName(items).map((item) => item.kcal)).toEqual([95, 600]);
  });

  it('returns newest first whatever the input order', () => {
    const items = [estimate('Curry', '2026-11-18T19:00:00+00:00'), estimate('Apple', '2026-11-20T08:00:00.5+00:00')];
    expect(latestByName(items).map((item) => item.name)).toEqual(['Apple', 'Curry']);
  });

  it('handles an empty list', () => {
    expect(latestByName([])).toEqual([]);
  });
});

describe('matchByName', () => {
  const named = (...names: string[]) => names.map((name) => ({ name }));
  const names = (items: { name: string }[]) => items.map((item) => item.name);

  it('matches a word anywhere in the name, ignoring case', () => {
    expect(names(matchByName(named('Red apple', 'Banana', 'APPLE pie'), 'apple'))).toEqual(['Red apple', 'APPLE pie']);
  });

  it('matches the start of a word', () => {
    expect(names(matchByName(named('Red apple', 'Pineapple'), 'app'))).toEqual(['Red apple']);
  });

  it('needs every query word to start some word in the name', () => {
    const items = named('Red apple', 'Green apple', 'Red curry');
    expect(names(matchByName(items, 'red app'))).toEqual(['Red apple']);
    expect(names(matchByName(items, '  RED   apple '))).toEqual(['Red apple']);
  });

  it('treats punctuation as a word break', () => {
    expect(names(matchByName(named('Apple (raw)', 'Chicken, grilled'), 'raw'))).toEqual(['Apple (raw)']);
    expect(names(matchByName(named('Chicken, grilled'), 'grill'))).toEqual(['Chicken, grilled']);
  });

  it('keeps the order given', () => {
    expect(names(matchByName(named('Apple juice', 'Red apple'), 'apple'))).toEqual(['Apple juice', 'Red apple']);
  });

  it('matches nothing for a blank query', () => {
    expect(matchByName(named('Red apple'), '   ')).toEqual([]);
  });
});
