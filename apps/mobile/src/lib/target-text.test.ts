import { describe, expect, it } from '@jest/globals';

import { grouped, leftText, totalsLabel } from './target-text';

describe('grouped', () => {
  it('rounds and puts commas between thousands', () => {
    expect(grouped(1240.4)).toBe('1,240');
    expect(grouped(12345)).toBe('12,345');
    expect(grouped(0)).toBe('0');
  });
});

describe('leftText', () => {
  it('says how many calories are left', () => {
    expect(leftText(1240, 2350)).toBe('1,110 kcal left');
  });

  it('says how many calories over', () => {
    expect(leftText(2470, 2350)).toBe('120 kcal over');
    expect(leftText(12345, 10000)).toBe('2,345 kcal over');
  });

  it('says 0 left exactly on the target', () => {
    expect(leftText(2350, 2350)).toBe('0 kcal left');
  });

  it('agrees with the rounded amount on the card', () => {
    expect(leftText(2349.6, 2350)).toBe('0 kcal left');
    expect(leftText(2350.4, 2350)).toBe('0 kcal left');
    expect(leftText(1240.5, 2350)).toBe('1,109 kcal left');
  });
});

describe('totalsLabel', () => {
  const target = { kcal: 2350, protein_g: 160, carbs_g: 270, fat_g: 80 };

  it('keeps the plain label without a target', () => {
    expect(totalsLabel({ kcal: 1240.2, protein_g: 91.6, carbs_g: 140, fat_g: 41 }, null)).toBe(
      '1240 calories eaten: 92 grams protein, 140 grams carbs, 41 grams fat',
    );
  });

  it('reads what is eaten, the target and what is left, then each macro', () => {
    expect(totalsLabel({ kcal: 1240.2, protein_g: 91.6, carbs_g: 140, fat_g: 41 }, target)).toBe(
      '1,240 of 2,350 calories eaten, 1,110 left. Protein 92 of 160 grams, carbs 140 of 270 grams, fat 41 of 80 grams',
    );
  });

  it('reads calories over the target', () => {
    expect(totalsLabel({ kcal: 2470, protein_g: 170, carbs_g: 270, fat_g: 80 }, target)).toBe(
      '2,470 of 2,350 calories eaten, 120 over. Protein 170 of 160 grams, carbs 270 of 270 grams, fat 80 of 80 grams',
    );
  });
});
