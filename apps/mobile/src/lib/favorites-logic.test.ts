import { describe, expect, it } from '@jest/globals';

import { favoriteKeys, favoriteRows, foodKey, mealKey, sameMeal } from './favorites-logic';

const item = (food_id: string | null, name: string, amount: number) => ({ food_id, name, amount });
const lunch = { id: 'm1', favorited_at: '2026-12-30T12:00:00.5+00:00', meal_items: [item('f1', 'Rice', 80), item(null, 'Curry', 300)] };
const snack = { id: 'm2', favorited_at: '2026-12-28T12:00:00+00:00', meal_items: [item('f2', 'Apple', 150)] };
const oats = { id: 'f3', favorited_at: '2026-12-29T12:00:00+00:00' };
const favorites = { foods: [oats], meals: [lunch, snack] };

describe('favoriteRows', () => {
  it('lists foods and meals together, last marked first', () => {
    expect(favoriteRows(favorites).map((row) => (row.kind === 'food' ? row.food.id : row.meal.id))).toEqual(['m1', 'f3', 'm2']);
  });
});

describe('favoriteKeys', () => {
  const keys = favoriteKeys(favorites);

  it('knows a favorite food', () => {
    expect(keys.has(foodKey('f3'))).toBe(true);
    expect(keys.has(foodKey('f1'))).toBe(false);
  });

  it('knows a meal by what is in it, so logging a favorite again shows it as one', () => {
    expect(keys.has(mealKey({ meal_items: [item(null, 'curry', 300), item('f1', 'Rice', 80)] }))).toBe(true);
  });

  it('does not take a meal changed later for the favorite', () => {
    expect(keys.has(mealKey({ meal_items: [item('f1', 'Rice', 100), item(null, 'Curry', 300)] }))).toBe(false);
  });

  it('never takes a one-item meal for the food itself', () => {
    expect(keys.has(foodKey('f2'))).toBe(false);
  });
});

describe('sameMeal', () => {
  it('finds every copy of a meal, so unmarking it leaves none', () => {
    const twice = { ...lunch, id: 'm4' };
    expect(sameMeal({ foods: [], meals: [lunch, snack, twice] }, lunch).map(({ id }) => id)).toEqual(['m1', 'm4']);
  });
});
