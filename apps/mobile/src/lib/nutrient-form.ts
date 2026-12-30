import {
  isPossiblePer100,
  micronutrientsPer100,
  STORED_MICRONUTRIENTS,
  type MicronutrientAmounts,
  type StoredMicronutrientKey,
} from '@hh/shared';

/** The vitamins and minerals of the food form, per serving, exactly as typed. */
export type NutrientText = Partial<Record<StoredMicronutrientKey, string>>;

/** The form's text for what was read from a label. */
export function nutrientTextFrom(read: Record<string, number> | undefined): NutrientText {
  const known = STORED_MICRONUTRIENTS.filter(({ key }) => read?.[key] !== undefined);
  return Object.fromEntries(known.map(({ key }) => [key, String(read![key])]));
}

/**
 * The amounts typed, per serving; blank means unknown. `problems` names those that cannot be saved: not a number, or
 * more than a serving can hold.
 */
export function readNutrients(text: NutrientText, serving: number): { amounts: MicronutrientAmounts; problems: StoredMicronutrientKey[] } {
  const amounts: MicronutrientAmounts = {};
  const problems: StoredMicronutrientKey[] = [];
  for (const { key } of STORED_MICRONUTRIENTS) {
    const typed = text[key]?.trim();
    if (!typed) continue;
    const amount = Number(typed);
    const per100 = serving > 0 ? micronutrientsPer100({ [key]: amount }, serving)[key]! : amount;
    if (isPossiblePer100(key, per100)) amounts[key] = amount;
    else problems.push(key);
  }
  return { amounts, problems };
}

/** "Vitamin D 2 mcg, Calcium 260 mg", or null when nothing is filled in. */
export function filledText(text: NutrientText): string | null {
  const filled = STORED_MICRONUTRIENTS.filter(({ key }) => text[key]?.trim());
  return filled.map(({ key, label, unit }) => `${label} ${text[key]!.trim()} ${unit}`).join(', ') || null;
}

/** What to say when a food was saved without all that belongs to it, or null when nothing is missing. */
export function notKeptText({ photo, nutrients }: { photo: boolean; nutrients: boolean }): string | null {
  const missing = [photo ? null : 'its label photo', nutrients ? null : 'its vitamins and minerals'].filter((part) => part !== null);
  return missing.length > 0 ? `The food was saved, but ${missing.join(' and ')} could not be kept.` : null;
}
