import type { MicronutrientTotal } from '@hh/shared';
import { MICRONUTRIENTS } from '@hh/shared';
import { describe, expect, it } from '@jest/globals';

import { amountText, incompleteText, percentText, sourceText, spokenTotal, unlistedText } from './nutrient-text';

const total = (key: string, amount: number | null, listed: number, of: number): MicronutrientTotal => ({
  nutrient: MICRONUTRIENTS.find((one) => one.key === key)!,
  amount,
  listed,
  of,
});

describe('amountText', () => {
  it('shows fewer decimals the bigger the amount is', () => {
    expect(amountText(1234.5, 'mg')).toBe('1,235 mg');
    expect(amountText(16.24, 'mcg')).toBe('16 mcg');
    expect(amountText(9.96, 'mcg')).toBe('10 mcg');
    expect(amountText(2.44, 'mcg')).toBe('2.4 mcg');
    expect(amountText(0.348, 'mg')).toBe('0.35 mg');
    expect(amountText(0, 'mg')).toBe('0 mg');
  });

  it('never shows a small amount as none', () => {
    expect(amountText(0.002, 'mg')).toBe('under 0.01 mg');
  });
});

describe('percentText', () => {
  it('is a whole percentage, and never shows a small share as none', () => {
    expect(percentText(total('calcium_mg', 325, 1, 1))).toBe('25%');
    expect(percentText(total('calcium_mg', 2600, 1, 1))).toBe('200%');
    expect(percentText(total('calcium_mg', 2, 1, 1))).toBe('under 1%');
    expect(percentText(total('calcium_mg', 0, 1, 1))).toBe('0%');
  });
});

describe('sourceText', () => {
  it('says so when some foods do not list it', () => {
    expect(sourceText(total('iron_mg', 4, 5, 7))).toBe('From 5 of 7 foods');
    expect(sourceText(total('iron_mg', 4, 1, 2))).toBe('From 1 of 2 foods');
    expect(sourceText(total('iron_mg', 4, 7, 7))).toBeNull();
  });
});

describe('incompleteText', () => {
  it('says once that totals may be higher, only when a food leaves something out', () => {
    expect(incompleteText([total('iron_mg', 4, 2, 2), total('calcium_mg', 4, 1, 2)])).toBe(
      "Some foods don't list every vitamin and mineral, so the real totals may be higher.",
    );
    expect(incompleteText([total('iron_mg', 4, 2, 2)])).toBeNull();
  });
});

describe('spokenTotal', () => {
  it('reads as one sentence', () => {
    expect(spokenTotal(total('vitamin_b12_mcg', 1.2, 1, 2))).toBe(
      'Vitamin B12, 1.2 micrograms, 50% of the Daily Value. From 1 of 2 foods.',
    );
    expect(spokenTotal(total('calcium_mg', 325, 2, 2))).toBe('Calcium, 325 milligrams, 25% of the Daily Value.');
  });
});

describe('unlistedText', () => {
  it('names what no food lists, as unknown rather than none', () => {
    const totals = [total('iron_mg', 4, 1, 1), total('biotin_mcg', null, 0, 1), total('iodine_mcg', null, 0, 1)];
    expect(unlistedText(totals)).toBe('Unknown, because no food here lists them: Biotin (B7), Iodine.');
    expect(unlistedText(totals.slice(0, 1))).toBeNull();
  });
});
