import { dvPercent, type Micronutrient, type MicronutrientTotal } from '@hh/shared';

import { grouped } from '@/lib/target-text';

const UNIT_WORDS: Record<Micronutrient['unit'], string> = { g: 'grams', mg: 'milligrams', mcg: 'micrograms' };

/** "1,235 mg", "2.4 mcg", "0.35 mg". An amount too small to show is "under 0.01 mg", not 0. */
export function amountText(amount: number, unit: string): string {
  if (amount > 0 && amount < 0.01) return `under 0.01 ${unit}`;
  const decimals = amount >= 9.95 ? 0 : amount >= 1 ? 1 : 2;
  return `${decimals === 0 ? grouped(amount) : Number(amount.toFixed(decimals))} ${unit}`;
}

/** "25%" of the Daily Value. Only for a total with an amount. */
export function percentText({ nutrient, amount }: MicronutrientTotal): string {
  const percent = dvPercent(nutrient, amount ?? 0);
  return amount && percent === 0 ? 'under 1%' : `${grouped(percent)}%`;
}

/** What an incomplete total is made of, or null when every food lists the nutrient. */
export function sourceText({ listed, of }: MicronutrientTotal): string | null {
  if (listed >= of) return null;
  return `From ${listed} of ${of} foods`;
}

/** Said once for all totals, or null when every food lists everything that is shown. */
export function incompleteText(totals: readonly MicronutrientTotal[]): string | null {
  return totals.some(({ listed, of }) => listed < of)
    ? "Some foods don't list every vitamin and mineral, so the real totals may be higher."
    : null;
}

/** One row for VoiceOver. */
export function spokenTotal(total: MicronutrientTotal): string {
  const { label, unit } = total.nutrient;
  const source = sourceText(total);
  return `${label}, ${amountText(total.amount ?? 0, UNIT_WORDS[unit])}, ${percentText(total)} of the Daily Value.${source ? ` ${source}.` : ''}`;
}

/** The nutrients none of the foods list, in one line, or null when there are none. */
export function unlistedText(totals: readonly MicronutrientTotal[]): string | null {
  const names = totals.filter(({ amount }) => amount === null).map(({ nutrient }) => nutrient.label);
  return names.length > 0 ? `Unknown, because no food here lists them: ${names.join(', ')}.` : null;
}
