import { progress, type Nutrients, type TargetNumbers } from '@hh/shared';

/** A whole number with commas between thousands, such as "2,350". */
export const grouped = (value: number): string => Math.round(value).toLocaleString('en-US');

/** What is left of a calorie target, or how far past it, from the whole number of calories the card shows. */
function kcalLeft(eaten: number, target: number): { amount: string; over: boolean } {
  const { left } = progress(Math.round(eaten), target);
  return { amount: grouped(Math.abs(left)), over: left < 0 };
}

/** "1,110 kcal left", or "120 kcal over" past the target. */
export function leftText(eaten: number, target: number): string {
  const { amount, over } = kcalLeft(eaten, target);
  return `${amount} kcal ${over ? 'over' : 'left'}`;
}

/** The totals card's one VoiceOver label. */
export function totalsLabel(totals: Nutrients, target: TargetNumbers | null): string {
  if (!target) {
    return `${Math.round(totals.kcal)} calories eaten: ${Math.round(totals.protein_g)} grams protein, ${Math.round(totals.carbs_g)} grams carbs, ${Math.round(totals.fat_g)} grams fat`;
  }
  const { amount, over } = kcalLeft(totals.kcal, target.kcal);
  const macro = (name: string, eaten: number, of: number) => `${name} ${grouped(eaten)} of ${grouped(of)} grams`;
  const macros = [
    macro('Protein', totals.protein_g, target.protein_g),
    macro('carbs', totals.carbs_g, target.carbs_g),
    macro('fat', totals.fat_g, target.fat_g),
  ].join(', ');
  return `${grouped(totals.kcal)} of ${grouped(target.kcal)} calories eaten, ${amount} ${over ? 'over' : 'left'}. ${macros}`;
}
