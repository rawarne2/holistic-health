import { describe, expect, it } from '@jest/globals';

import { filledText, notKeptText, nutrientTextFrom, readNutrients } from './nutrient-form';

describe('nutrientTextFrom', () => {
  it('shows what was read, also a 0, and leaves the rest blank', () => {
    expect(nutrientTextFrom({ calcium_mg: 260, vitamin_d_mcg: 0 })).toEqual({ calcium_mg: '260', vitamin_d_mcg: '0' });
    expect(nutrientTextFrom(undefined)).toEqual({});
  });

  it('leaves out a nutrient this version does not know', () => {
    expect(nutrientTextFrom({ chromium_mcg: 35, iron_mg: 2 })).toEqual({ iron_mg: '2' });
  });
});

describe('readNutrients', () => {
  it('reads what is typed, and blank as unknown, not 0', () => {
    expect(readNutrients({ iron_mg: ' 2.5 ', calcium_mg: '', vitamin_d_mcg: '0', zinc_mg: '  ' }, 55)).toEqual({
      amounts: { iron_mg: 2.5, vitamin_d_mcg: 0 },
      problems: [],
    });
  });

  it('names what is not an amount', () => {
    expect(readNutrients({ iron_mg: '1.2.3', calcium_mg: '-5', zinc_mg: '1' }, 55).problems).toEqual(['calcium_mg', 'iron_mg']);
  });

  it('names what weighs more than the serving, which is a slip in the number or its unit', () => {
    expect(readNutrients({ calcium_mg: '1300', vitamin_b12_mcg: '1000' }, 1.2).problems).toEqual(['calcium_mg']);
  });

  it('does not judge an amount before the serving is filled in', () => {
    for (const serving of [0, Number.NaN]) expect(readNutrients({ calcium_mg: '1300' }, serving).problems).toEqual([]);
  });
});

describe('filledText', () => {
  it('lists what is filled in, in the order of the list', () => {
    expect(filledText({ iron_mg: '2', vitamin_d_mcg: '0', zinc_mg: ' ' })).toBe('Vitamin D 0 mcg, Iron 2 mg');
    expect(filledText({})).toBeNull();
  });
});

describe('notKeptText', () => {
  it('says what was not saved with the food', () => {
    expect(notKeptText({ photo: true, nutrients: true })).toBeNull();
    expect(notKeptText({ photo: false, nutrients: true })).toBe('The food was saved, but its label photo could not be kept.');
    expect(notKeptText({ photo: true, nutrients: false })).toBe('The food was saved, but its vitamins and minerals could not be kept.');
    expect(notKeptText({ photo: false, nutrients: false })).toBe(
      'The food was saved, but its label photo and its vitamins and minerals could not be kept.',
    );
  });
});
