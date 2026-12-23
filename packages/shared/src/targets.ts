import { z } from "zod";

export const SexSchema = z.enum(["female", "male", "unspecified"]);
export const ActivitySchema = z.enum(["sedentary", "light", "moderate", "very", "extra"]);
export const GoalSchema = z.enum(["lose", "maintain", "gain"]);

export type Sex = z.infer<typeof SexSchema>;
export type Activity = z.infer<typeof ActivitySchema>;
export type Goal = z.infer<typeof GoalSchema>;

/** The paces offered for each goal, in pounds a week. */
export const WEEKLY_LB: Record<Goal, readonly number[]> = {
  lose: [0.5, 1, 1.5],
  maintain: [0],
  gain: [0.25, 0.5],
};

export type TargetAnswers = {
  sex: Sex;
  /** "YYYY-MM-DD" */
  birthDate: string;
  heightCm: number;
  weightKg: number;
  activity: Activity;
  goal: Goal;
  weeklyLb: number;
};

export type TargetNumbers = { kcal: number; protein_g: number; carbs_g: number; fat_g: number };

export type TargetLimit = "max_cut" | "floor";

export type CalculatedTargets = TargetNumbers & {
  restingKcal: number;
  maintenanceKcal: number;
  /** The limits that changed the result, in the order applied. */
  limits: TargetLimit[];
};

const SEX_OFFSET: Record<Sex, number> = { male: 5, female: -161, unspecified: -78 };
const ACTIVITY_FACTOR: Record<Activity, number> = {
  sedentary: 1.2,
  light: 1.375,
  moderate: 1.55,
  very: 1.725,
  extra: 1.9,
};
/** A pound a week is 500 kcal a day. */
export const KCAL_PER_WEEKLY_LB = 500;
/** The biggest cut, as a share of maintenance. */
export const MAX_CUT_SHARE = 0.25;
/** The share of calories that comes from fat. */
export const FAT_SHARE = 0.3;
const KG_PER_LB = 0.45359237;
const CM_PER_INCH = 2.54;

const roundTo = (value: number, step: number) => Math.round(value / step) * step;

/** Grams of protein a day for each kg of body weight. */
export function proteinPerKg(goal: Goal): number {
  return goal === "lose" ? 2 : 1.6;
}

/** The fewest calories a day the app will set. */
export function kcalFloor(sex: Sex): number {
  return sex === "female" ? 1200 : 1500;
}

/** Whole years from `birthDate` to `day`, both "YYYY-MM-DD". */
export function ageOn(birthDate: string, day: string): number {
  const years = Number(day.slice(0, 4)) - Number(birthDate.slice(0, 4));
  return day.slice(5) < birthDate.slice(5) ? years - 1 : years;
}

export function bmi(heightCm: number, weightKg: number): number {
  return weightKg / (heightCm / 100) ** 2;
}

/** Why these answers cannot get targets, or null. An answer not given yet is not checked. */
export function targetBlock(
  answers: { [K in keyof TargetAnswers]: TargetAnswers[K] | null },
  day: string,
): "under_18" | "height" | "weight" | "underweight" | null {
  const { birthDate, heightCm, weightKg, goal } = answers;
  // Written as "not in range" so that unreadable input (NaN, an empty date) is blocked too.
  const outside = (value: number, least: number, most: number) => !(value >= least && value <= most);
  if (birthDate !== null && outside(ageOn(birthDate, day), 18, 120)) return "under_18";
  if (heightCm !== null && outside(heightCm, 120, 230)) return "height";
  if (weightKg !== null && outside(weightKg, 35, 300)) return "weight";
  if (goal === "lose" && heightCm !== null && weightKg !== null && bmi(heightCm, weightKg) < 18.5) return "underweight";
  return null;
}

/** Daily targets for these answers. Check `targetBlock` first: this does not. */
export function calculateTargets(answers: TargetAnswers, day: string): CalculatedTargets {
  const { sex, birthDate, heightCm, weightKg, activity, goal, weeklyLb } = answers;
  const resting = 10 * weightKg + 6.25 * heightCm - 5 * ageOn(birthDate, day) + SEX_OFFSET[sex];
  const maintenance = resting * ACTIVITY_FACTOR[activity];
  const limits: TargetLimit[] = [];

  let change = goal === "maintain" ? 0 : weeklyLb * KCAL_PER_WEEKLY_LB;
  if (goal === "lose") {
    const maxCut = maintenance * MAX_CUT_SHARE;
    if (change > maxCut) {
      change = maxCut;
      limits.push("max_cut");
    }
    change = -change;
  }
  let allowed = maintenance + change;
  if (allowed < kcalFloor(sex)) {
    allowed = kcalFloor(sex);
    limits.push("floor");
  }
  const kcal = roundTo(allowed, 10);

  // Protein is counted on no more than the weight at a BMI of 30, and is at most 35% of calories.
  const proteinWeight = Math.min(weightKg, 30 * (heightCm / 100) ** 2);
  const proteinWanted = roundTo(proteinPerKg(goal) * proteinWeight, 5);
  // 35% of calories at 4 kcal a gram, down to 5 g; whole numbers, so floating point cannot lose 5 g.
  const proteinMost = Math.floor((kcal * 7) / 400) * 5;
  const protein_g = Math.min(proteinWanted, proteinMost);
  const fat_g = roundTo((FAT_SHARE * kcal) / 9, 5);
  const carbs_g = Math.max(0, roundTo((kcal - macroKcal({ protein_g, carbs_g: 0, fat_g })) / 4, 5));

  return {
    restingKcal: Math.round(resting),
    maintenanceKcal: Math.round(maintenance),
    kcal,
    protein_g,
    carbs_g,
    fat_g,
    limits,
  };
}

export function macroKcal(t: Pick<TargetNumbers, "protein_g" | "carbs_g" | "fat_g">): number {
  return 4 * t.protein_g + 4 * t.carbs_g + 9 * t.fat_g;
}

/** A typed number such as "2,350", rounded to a whole number, or null if it is not one. */
export function parseWholeNumber(text: string): number | null {
  const trimmed = text.trim();
  // Commas only between groups of three, so a decimal comma ("160,5") is not read as 1605.
  if (!/^(\d+|\d{1,3}(,\d{3})+)(\.\d+)?$/.test(trimmed)) return null;
  return Math.round(Number(trimmed.replaceAll(",", "")));
}

/** The newest row in effect on `day` ("YYYY-MM-DD"), or null before the first. */
export function targetForDay<T extends { effective_from: string }>(rows: readonly T[], day: string): T | null {
  let newest: T | null = null;
  for (const row of rows) {
    if (row.effective_from <= day && (!newest || row.effective_from > newest.effective_from)) newest = row;
  }
  return newest;
}

/** How full a progress bar is (0 to 1) and what is left of the target; `left` is negative when over. */
export function progress(eaten: number, target: number): { fraction: number; left: number } {
  const fraction = target > 0 ? Math.min(1, eaten / target) : eaten > 0 ? 1 : 0;
  return { fraction, left: target - eaten };
}

export function lbFromKg(kg: number): number {
  return kg / KG_PER_LB;
}

export function kgFromLb(lb: number): number {
  return lb * KG_PER_LB;
}

/** Height to the nearest inch, as feet and 0 to 11 inches. */
export function feetInchesFromCm(cm: number): { feet: number; inches: number } {
  const total = Math.round(cm / CM_PER_INCH);
  return { feet: Math.floor(total / 12), inches: total % 12 };
}

export function cmFromFeetInches(feet: number, inches: number): number {
  return (feet * 12 + inches) * CM_PER_INCH;
}
