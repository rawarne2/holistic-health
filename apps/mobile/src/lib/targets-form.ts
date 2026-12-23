import {
  FAT_SHARE,
  KCAL_PER_WEEKLY_LB,
  MAX_CUT_SHARE,
  cmFromFeetInches,
  feetInchesFromCm,
  kcalFloor,
  kgFromLb,
  lbFromKg,
  macroKcal,
  parseWholeNumber,
  proteinPerKg,
  targetBlock,
  type Activity,
  type CalculatedTargets,
  type Goal,
  type Sex,
  type TargetAnswers,
  type TargetNumbers,
} from '@hh/shared';

import { grouped } from '@/lib/target-text';
import type { DailyTargets, Units } from '@/lib/targets';

/** The height and weight fields as typed, for both units. Typing in one unit fills in the other's. */
type MeasureText = { feet: string; inches: string; cm: string; lb: string; kg: string };
export type MeasureField = keyof MeasureText;

export type NumberField = keyof TargetNumbers;
export type NumbersText = Record<NumberField, string>;

/** The Daily targets form: choices (null until made) and typed text. */
export type TargetsForm = {
  units: Units;
  goal: Goal | null;
  weeklyLb: number | null;
  sex: Sex | null;
  /** "YYYY-MM-DD" */
  birthDate: string | null;
  text: MeasureText;
  /** The height and weight behind the text, which may be rounded. Null when the text is not a number. */
  heightCm: number | null;
  weightKg: number | null;
  activity: Activity | null;
  /** The four numbers once you change one by hand, else null: the calculated ones are shown. */
  edited: NumbersText | null;
};

export function emptyForm(units: Units): TargetsForm {
  return {
    units,
    goal: null,
    weeklyLb: null,
    sex: null,
    birthDate: null,
    text: { feet: '', inches: '', cm: '', lb: '', kg: '' },
    heightCm: null,
    weightKg: null,
    activity: null,
    edited: null,
  };
}

/** The form filled in from saved targets. Hand-edited numbers stay; the others are calculated again. */
export function formFromTargets(row: DailyTargets, units: Units): TargetsForm {
  return {
    units,
    goal: row.goal,
    weeklyLb: row.weekly_lb,
    sex: row.sex,
    birthDate: row.birth_date,
    text: {
      ...feetInchesText(row.height_cm),
      cm: oneDecimal(row.height_cm),
      lb: oneDecimal(lbFromKg(row.weight_kg)),
      kg: oneDecimal(row.weight_kg),
    },
    heightCm: row.height_cm,
    weightKg: row.weight_kg,
    activity: row.activity,
    edited: row.is_custom ? numbersText(row) : null,
  };
}

/** Shows the other units' fields. The height and weight behind them, and all typed text, stay. */
export function switchUnits(form: TargetsForm, units: Units): TargetsForm {
  return { ...form, units };
}

const STARTING_PACE: Record<Goal, number> = { lose: 1, maintain: 0, gain: 0.25 };

/** A new goal starts at its own pace: the database rejects a pace the goal does not offer. */
export function chooseGoal(form: TargetsForm, goal: Goal): TargetsForm {
  return form.goal === goal ? form : { ...form, goal, weeklyLb: STARTING_PACE[goal] };
}

/** Types into a height or weight field. Text already shown changes nothing, so a saved value is never rounded. */
export function typeMeasure(form: TargetsForm, field: MeasureField, value: string): TargetsForm {
  if (form.text[field] === value) return form;
  const text = { ...form.text, [field]: value };
  switch (field) {
    case 'feet':
    case 'inches': {
      const heightCm = cmFromText(text.feet, text.inches);
      return { ...form, heightCm, text: { ...text, cm: oneDecimal(heightCm) } };
    }
    case 'cm': {
      const heightCm = readMeasure(value);
      return { ...form, heightCm, text: { ...text, ...feetInchesText(heightCm) } };
    }
    case 'lb': {
      const lb = readMeasure(value);
      const weightKg = lb === null ? null : kgFromLb(lb);
      return { ...form, weightKg, text: { ...text, kg: oneDecimal(weightKg) } };
    }
    case 'kg': {
      const weightKg = readMeasure(value);
      return { ...form, weightKg, text: { ...text, lb: oneDecimal(weightKg === null ? null : lbFromKg(weightKg)) } };
    }
  }
}

/** A typed height or weight, with a decimal point or comma, or null if it is not a number. */
function readMeasure(text: string): number | null {
  const trimmed = text.trim();
  return /^\d+([.,]\d*)?$/.test(trimmed) ? Number(trimmed.replace(',', '.')) : null;
}

/** Feet with blank inches is a whole number of feet. */
function cmFromText(feetText: string, inchesText: string): number | null {
  const feet = readMeasure(feetText);
  const inches = inchesText.trim() === '' ? 0 : readMeasure(inchesText);
  return feet === null || inches === null || inches >= 12 ? null : cmFromFeetInches(feet, inches);
}

function feetInchesText(cm: number | null): { feet: string; inches: string } {
  if (cm === null) return { feet: '', inches: '' };
  const { feet, inches } = feetInchesFromCm(cm);
  return { feet: String(feet), inches: String(inches) };
}

const oneDecimal = (value: number | null): string => (value === null ? '' : String(Math.round(value * 10) / 10));

/** The answers, or null until every one is there and readable. Check `problemText` before calculating with them. */
export function answersFrom(form: TargetsForm): TargetAnswers | null {
  const { sex, birthDate, heightCm, weightKg, activity, goal, weeklyLb } = form;
  if (
    sex === null ||
    birthDate === null ||
    heightCm === null ||
    weightKg === null ||
    activity === null ||
    goal === null ||
    weeklyLb === null
  ) {
    return null;
  }
  return { sex, birthDate, heightCm, weightKg, activity, goal, weeklyLb };
}

const CHECK_HEIGHT = 'Check your height.';
const CHECK_WEIGHT = 'Check your weight.';
const BLOCK_TEXT: Record<NonNullable<ReturnType<typeof targetBlock>>, string> = {
  under_18: 'Daily targets are for adults 18 and over.',
  height: CHECK_HEIGHT,
  weight: CHECK_WEIGHT,
  underweight:
    "Your weight is already below the usual range for your height, so losing isn't available here. A doctor or dietitian can help.",
};

/**
 * Why the form cannot get targets on `day` ("YYYY-MM-DD"), judging only the answers given so far, or null.
 * `typing` leaves out height and weight problems, for while one of those fields has focus: "1" on the way
 * to "180" is not a mistake.
 */
export function problemText(form: TargetsForm, day: string, typing = false): string | null {
  const block = targetBlock(form, day);
  if (block === 'under_18') return BLOCK_TEXT.under_18;
  if (typing) return null;
  const { text, units } = form;
  const [height, weight] = units === 'imperial' ? [text.feet, text.lb] : [text.cm, text.kg];
  if (form.heightCm === null && height.trim() !== '') return CHECK_HEIGHT;
  if (form.weightKg === null && weight.trim() !== '') return CHECK_WEIGHT;
  return block && BLOCK_TEXT[block];
}

/** A pace in the chosen units, such as "0.5 lb a week" or "0.23 kg a week". */
export function paceText(weeklyLb: number, units: Units): string {
  const pace = units === 'imperial' ? `${weeklyLb} lb` : `${Math.round(kgFromLb(weeklyLb) * 100) / 100} kg`;
  return `${pace} a week`;
}

export function numbersText(numbers: TargetNumbers): NumbersText {
  return {
    kcal: String(numbers.kcal),
    protein_g: String(numbers.protein_g),
    carbs_g: String(numbers.carbs_g),
    fat_g: String(numbers.fat_g),
  };
}

/** Types into one of the four numbers. Typing back to what was calculated ends the edit. */
export function typeNumber(form: TargetsForm, calculated: TargetNumbers, field: NumberField, value: string): TargetsForm {
  const original = numbersText(calculated);
  const shown = form.edited ?? original;
  if (shown[field] === value) return form;
  const edited = { ...shown, [field]: value };
  const unchanged = NUMBER_FIELDS.every((name) => edited[name] === original[name]);
  return { ...form, edited: unchanged ? null : edited };
}

const NUMBER_FIELDS = ['kcal', 'protein_g', 'carbs_g', 'fat_g'] as const;
const NUMBER_NAMES: Record<NumberField, string> = { kcal: 'calories', protein_g: 'protein', carbs_g: 'carbs', fat_g: 'fat' };

// The most the database takes.
const MOST_KCAL = 10_000;
const MOST_GRAMS = 2_000;

type ReadNumbers = { numbers: TargetNumbers; error: null } | { numbers: null; error: string };

/** The four numbers as typed, or the first reason they cannot be saved. */
export function readNumbers(text: NumbersText, sex: Sex): ReadNumbers {
  const fail = (error: string): ReadNumbers => ({ numbers: null, error });
  const numbers: TargetNumbers = { kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0 };
  for (const field of NUMBER_FIELDS) {
    const value = parseWholeNumber(text[field]);
    if (value === null) return fail(`Enter a number for ${NUMBER_NAMES[field]}.`);
    if (field === 'kcal') {
      if (value < kcalFloor(sex)) return fail(`The lowest this app will set is ${grouped(kcalFloor(sex))} kcal a day.`);
      if (value > MOST_KCAL) return fail(`The highest this app will set is ${grouped(MOST_KCAL)} kcal a day.`);
    } else if (value > MOST_GRAMS) {
      return fail(`The highest this app will set for ${NUMBER_NAMES[field]} is ${grouped(MOST_GRAMS)} g a day.`);
    }
    numbers[field] = value;
  }
  return { numbers, error: null };
}

/** Whether any number differs from the calculated one. */
export function isCustom(numbers: TargetNumbers, calculated: TargetNumbers): boolean {
  return NUMBER_FIELDS.some((field) => numbers[field] !== calculated[field]);
}

/**
 * The row to save, starting on `day`. Built field by field: `saveTargets` sends every key it is given,
 * and the database rejects a key that is not a column, such as `calculateTargets`' `limits`.
 */
export function targetsRow(
  answers: TargetAnswers,
  numbers: TargetNumbers,
  calculated: TargetNumbers,
  day: string,
): DailyTargets {
  return {
    effective_from: day,
    kcal: numbers.kcal,
    protein_g: numbers.protein_g,
    carbs_g: numbers.carbs_g,
    fat_g: numbers.fat_g,
    is_custom: isCustom(numbers, calculated),
    sex: answers.sex,
    birth_date: answers.birthDate,
    height_cm: answers.heightCm,
    weight_kg: answers.weightKg,
    activity: answers.activity,
    goal: answers.goal,
    weekly_lb: answers.weeklyLb,
  };
}

/**
 * The saved rows once `row` is saved. It replaces its own day, and any later day goes, as `saveTargets` does:
 * a row dated tomorrow (saved further east) would otherwise take over again tomorrow.
 */
export function rowsAfterSave(rows: readonly DailyTargets[], row: DailyTargets): DailyTargets[] {
  return [row, ...rows.filter((other) => other.effective_from < row.effective_from)];
}

/** What the macros add up to, when that is more than 50 kcal from the calories, else null. */
export function macroSumText(numbers: TargetNumbers): string | null {
  const sum = macroKcal(numbers);
  if (Math.abs(sum - numbers.kcal) <= 50) return null;
  return `Your protein, carbs and fat add up to ${grouped(sum)} kcal, not ${grouped(numbers.kcal)}.`;
}

const percent = (share: number): string => `${Math.round(share * 100)}%`;

/** The lines of "How this was worked out". `custom` when the numbers shown were changed by hand. */
export function workedOut(calculated: CalculatedTargets, answers: TargetAnswers, custom = false): string[] {
  const { restingKcal, maintenanceKcal, kcal, protein_g, carbs_g, fat_g } = calculated;
  const { goal, weeklyLb, weightKg, sex } = answers;

  const change = `${grouped(weeklyLb * KCAL_PER_WEEKLY_LB)} kcal a day`;
  const goalLine: Record<Goal, string> = {
    lose: `To lose weight: ${change} less.`,
    maintain: 'To maintain your weight: no change.',
    gain: `To gain weight: ${change} more.`,
  };

  const limitLines = calculated.limits.map((limit) =>
    limit === 'max_cut'
      ? `A cut is never more than ${percent(MAX_CUT_SHARE)} of maintenance.`
      : `The target is never below ${grouped(kcalFloor(sex))} kcal a day.`,
  );
  if (goal === 'lose' && limitLines.length > 0) {
    limitLines.push(
      kcal >= maintenanceKcal
        ? "The lowest target is about what you already burn, so your weight isn't expected to change."
        : 'So the pace will be slower than the one you picked.',
    );
  }

  const proteinRate = proteinPerKg(goal);
  const heldDown = protein_g < Math.round((proteinRate * weightKg) / 5) * 5;
  const proteinFrom = `${proteinRate} g per kg of body weight`;

  return [
    ...(custom ? ['These are the calculated numbers, before your changes.'] : []),
    `Resting burn: ${grouped(restingKcal)} kcal a day.`,
    `Maintenance, with your activity: ${grouped(maintenanceKcal)} kcal a day.`,
    goalLine[goal],
    ...limitLines,
    `Calories: ${grouped(kcal)} kcal a day.`,
    heldDown
      ? `Protein: ${protein_g} g, less than ${proteinFrom} because of the limits for your height and calories.`
      : `Protein: ${protein_g} g, from ${proteinFrom}.`,
    `Fat: ${fat_g} g, from ${percent(FAT_SHARE)} of calories.`,
    `Carbs: ${carbs_g} g, from the calories left.`,
  ];
}
