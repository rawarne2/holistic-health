import type { LabelDraft } from '@hh/shared';
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { QueryClient } from '@tanstack/react-query';

import { button, field, render, text, type Screen } from '@/test/render';

jest.mock('expo-image', () => ({ Image: () => null }));

import type { FoodToEdit, FoodValues } from '@/lib/my-foods';
const { FoodForm, formFromFood, formTextFromLabel } = jest.requireActual<typeof import('./food-form')>('./food-form');

const CEREAL: LabelDraft = {
  is_nutrition_label: true,
  product_name: 'Oat squares',
  brand: null,
  serving_label: '1 cup',
  serving_amount: 50,
  serving_unit: 'g',
  sold_state: null,
  servings_per_container: null,
  kcal: 200,
  protein_g: 5,
  carbs_g: 40,
  fat_g: 2,
  sat_fat_g: null,
  fiber_g: null,
  sugar_g: null,
  sodium_mg: null,
  micronutrients: { iron_mg: 8, calcium_mg: 130, zinc_mg: 3 },
};
const SECTION = 'Vitamins and minerals, optional';

let screen: Screen;
const onSave = jest.fn<(values: FoodValues) => void>();
const open = async (draft: LabelDraft) => {
  screen = await render(
    <FoodForm
      initial={formTextFromLabel(draft)}
      micronutrients={draft.micronutrients}
      saveLabel="Save"
      saving={false}
      error={null}
      onSave={onSave}
    />,
    { client: new QueryClient() },
  );
};
const save = () => screen.press(button('Save'));

beforeEach(() => {
  onSave.mockReset();
  jest.useFakeTimers({ doNotFake: ['queueMicrotask', 'nextTick'] });
});
afterEach(async () => {
  await screen.close();
  jest.useRealTimers();
});

it('is closed at first, and lists what was read so nothing is saved unseen', async () => {
  await open(CEREAL);
  expect(field('Iron (mg)')).toBeNull();
  expect(text()).toContain('Calcium 130 mg, Iron 8 mg, Zinc 3 mg');
  await save();
  expect(onSave.mock.calls[0]![0]).toMatchObject({ kcal_per_100: 400, micronutrients: { calcium_mg: 260, iron_mg: 16, zinc_mg: 6 } });
});

it('opens on the common four and what was read, with the rest behind a button', async () => {
  await open(CEREAL);
  await screen.press(button(`${SECTION}. Calcium 130 mg, Iron 8 mg, Zinc 3 mg`));
  for (const label of ['Vitamin D (mcg)', 'Calcium (mg)', 'Iron (mg)', 'Potassium (mg)', 'Zinc (mg)']) expect(field(label)).not.toBeNull();
  expect(field('Vitamin D (mcg)')!.value).toBe('');
  expect(field('Magnesium (mg)')).toBeNull();
  await screen.press(button('More vitamins and minerals'));
  expect(field('Magnesium (mg)')).not.toBeNull();
});

it('saves what you change, and nothing for a field you empty', async () => {
  await open(CEREAL);
  await screen.press(button(`${SECTION}. Calcium 130 mg, Iron 8 mg, Zinc 3 mg`));
  await screen.type('Iron (mg)', '9');
  await screen.type('Zinc (mg)', '');
  await screen.type('Vitamin D (mcg)', '0');
  await save();
  expect(onSave.mock.calls[0]![0].micronutrients).toEqual({ vitamin_d_mcg: 0, calcium_mg: 260, iron_mg: 18 });
});

it('saves a food without any, as before', async () => {
  await open({ ...CEREAL, micronutrients: undefined });
  expect(button(SECTION)).toBeTruthy();
  await save();
  expect(onSave.mock.calls[0]![0].micronutrients).toEqual({});
});

it('opens by itself on an amount no serving can hold, and stays open once it is right', async () => {
  await open({ ...CEREAL, micronutrients: { iron_mg: 80_000 } });
  expect(text()).toContain('Iron (mg) · check the label');
  expect(button('Save').disabled).toBe(true);
  await screen.type('Iron (mg)', '8');
  expect(field('Iron (mg)')!.value).toBe('8');
  expect(button('Save').disabled).toBe(false);
});

describe('one of your foods', () => {
  // Per 30 g: 113 kcal, 3.5 g protein, 23 g carbs, 1.1 g fat, 8 mg iron. None of these is a round number per 100.
  const STORED = {
    name: 'Oat squares',
    detail: 'honey',
    brand: 'Mill',
    basis_unit: 'g',
    serving_label: '1 cup',
    serving_amount: 30,
    kcal_per_100: 376.67,
    protein_g_per_100: 11.67,
    carbs_g_per_100: 76.67,
    fat_g_per_100: 3.67,
    fiber_g_per_100: 9.33,
    sugar_g_per_100: 0,
    sat_fat_g_per_100: null,
    sodium_mg_per_100: 433.33,
    cooked_kind: 'oats',
    micronutrients: { iron_mg: 26.667, vitamin_d_mcg: 6.667 },
  } as const;
  const food: FoodToEdit = { ...STORED, id: 'f', source: 'label', label_photo_path: null, is_mine: true, times_logged: 0, last_logged_at: null };
  const edit = async (one: FoodToEdit) => {
    screen = await render(
      <FoodForm {...formFromFood(one)} scanned={false} saveLabel="Save" saving={false} error={null} onSave={onSave} />,
      { client: new QueryClient() },
    );
  };

  it('reads as it was typed, and saves the same again when nothing is changed', async () => {
    await edit(food);
    expect([field('Calories')!.value, field('Protein (g)')!.value, field('Saturated fat (g)')!.value, field('Sugar (g)')!.value]).toEqual(['113', '3.5', '', '0']);
    expect(text()).toContain('Vitamin D 2 mcg, Iron 8 mg');
    await save();
    expect(onSave.mock.calls[0]![0]).toEqual(STORED);
  });

  it('does so for a small serving too, where a hundredth of a gram counts', async () => {
    const spice = { ...STORED, serving_amount: 3, kcal_per_100: 376.61, micronutrients: { iron_mg: 0.411 } };
    await edit({ ...food, ...spice });
    await save();
    expect(onSave.mock.calls[0]![0]).toEqual(spice);
  });

  it('keeps the numbers per serving when only the weight of the serving was wrong', async () => {
    await edit(food);
    await screen.type('which weighs (g)', '40');
    await save();
    expect(onSave.mock.calls[0]![0]).toMatchObject({ kcal_per_100: 282.5, serving_amount: 40, micronutrients: { iron_mg: 20, vitamin_d_mcg: 5 } });
  });

  it('is per 100 when it was saved without a serving, and keeps "None" for a name that cooks', async () => {
    await edit({ ...food, name: 'Pasta', serving_label: null, serving_amount: null, cooked_kind: 'none' });
    expect([field('One serving is')!.value, field('Calories')!.value]).toEqual(['100 g', '376.67']);
    await save();
    expect(onSave.mock.calls[0]![0]).toMatchObject({ kcal_per_100: 376.67, cooked_kind: 'none' });
  });
});
