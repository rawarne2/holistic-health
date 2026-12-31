/**
 * The weekly review: what a finished week looked like, and at most one suggested change to the targets, for the
 * user to approve. Fixed rules, no AI. It never looks at answers to check-ins, never touches the workout plan, and
 * never suggests eating less: without a weight log there is nothing safe to base that on.
 */
import { addDaysToKey, openSessions, runForPlan, sessionsForDay, weekdayOf, type LoggedForPlan, type TrainingPlan } from "./plan";
import { calculateTargets, type TargetAnswers, type TargetNumbers } from "./targets";

/** A Sunday counts as the end of its week from this local hour on. */
const WEEK_ENDS_HOUR = 17;

export const REVIEW_LIMITS = {
  /** Days with food logged before anything is suggested. */
  loggedDays: 5,
  /** Average protein under this share of the target. */
  proteinShare: 0.85,
  /** The least protein suggested, in grams for each kg of body weight. */
  proteinPerKg: 1.2,
  /** How far over the calories the average must be, and the most they are raised: 10%. */
  kcalShare: 0.1,
  /** A smaller change is not worth asking about. */
  leastKcal: 50,
} as const;

/** The Monday of the newest finished week. */
export function newestWeek(today: string, hour: number): string {
  const weekday = weekdayOf(today);
  const monday = addDaysToKey(today, 1 - weekday);
  return weekday === 7 && hour >= WEEK_ENDS_HOUR ? monday : addDaysToKey(monday, -7);
}

type Eaten = Pick<TargetNumbers, "kcal" | "protein_g">;

export type ReviewDay = {
  day: string;
  /** Null when no food is logged: unknown, not zero. */
  eaten: Eaten | null;
  /** The targets that applied that day. */
  target: TargetNumbers | null;
  /** In start order. */
  workouts: (LoggedForPlan & { minutes: number })[];
  /** From the run log. */
  runs: { meters: number; seconds: number }[];
};

export type WeekReview = {
  start: string;
  end: string;
  daysLogged: number;
  /** Over the days with food logged. */
  average: Eaten | null;
  /** The targets of those same days, averaged; null when one of them had none. */
  target: Eaten | null;
  /** Sessions the plan had, rest and skipped ones left out, and how many a workout or a run closed. */
  planned: number;
  done: number;
  workouts: number;
  /** Of the workouts only. */
  minutes: number;
  runs: number;
  /** Meters over all of them. */
  run_m: number;
};

function averageOf(values: Eaten[]): Eaten | null {
  if (values.length === 0) return null;
  const mean = (key: keyof Eaten) => Math.round(values.reduce((sum, v) => sum + v[key], 0) / values.length);
  return { kcal: mean("kcal"), protein_g: mean("protein_g") };
}

/** The food side of a week: averages over the days with food logged, beside the targets of those same days. */
export function weekFood(days: Pick<ReviewDay, "eaten" | "target">[]): Pick<WeekReview, "daysLogged" | "average" | "target"> {
  const logged = days.filter((day) => day.eaten !== null);
  const targets = logged.flatMap((day) => (day.target ? [day.target] : []));
  return {
    daysLogged: logged.length,
    average: averageOf(logged.map((day) => day.eaten!)),
    target: targets.length === logged.length ? averageOf(targets) : null,
  };
}

/** What a week looked like. `days` are its seven days, Monday first. */
export function weekReview(days: ReviewDay[], plan: TrainingPlan): WeekReview {
  let planned = 0;
  let open = 0;
  for (const { day, workouts, runs } of days) {
    const sessions = sessionsForDay(plan, day).sessions.filter(({ session }) => session.kind !== "rest");
    planned += sessions.length;
    open += openSessions(sessions, [...workouts, ...runs.map((run) => runForPlan(run.meters))]).length;
  }
  const workouts = days.flatMap((day) => day.workouts);
  const runs = days.flatMap((day) => day.runs);
  return {
    start: days[0]!.day,
    end: days.at(-1)!.day,
    ...weekFood(days),
    planned,
    done: planned - open,
    workouts: workouts.length,
    minutes: workouts.reduce((sum, workout) => sum + workout.minutes, 0),
    runs: runs.length,
    run_m: Math.round(runs.reduce((sum, run) => sum + run.meters, 0) * 100) / 100,
  };
}

export const SUGGESTION_KINDS = ["protein", "pace"] as const;
export type SuggestionKind = (typeof SUGGESTION_KINDS)[number];
export type TargetSuggestion = { kind: SuggestionKind; before: TargetNumbers; after: TargetNumbers };

type SuggestionInput = {
  /** The week's seven days, Monday first. */
  days: ReviewDay[];
  today: string;
  /** The targets in use now, and since when. */
  targets: (TargetNumbers & { effective_from: string }) | null;
  /** What those targets were worked out from. */
  answers: TargetAnswers | null;
  /** An eating concern in the last 24 hours: suggest nothing. */
  quiet: boolean;
};

/** The one change worth suggesting after a week, or null. */
export function suggestionFor({ days, today, targets, answers, quiet }: SuggestionInput): TargetSuggestion | null {
  if (quiet || !targets || !answers) return null;
  // The week shows from Sunday 5 pm, with that Sunday's dinner still to come: only days that are over count here.
  const eaten = days.filter(({ day }) => day < today).flatMap((day) => (day.eaten ? [day.eaten] : []));
  const average = averageOf(eaten);
  // Targets newer than the week have not had a week yet. This also ends the suggestion once it is approved.
  if (!average || eaten.length < REVIEW_LIMITS.loggedDays || targets.effective_from > days[0]!.day) return null;
  const { kcal, protein_g, carbs_g, fat_g } = targets;
  const before: TargetNumbers = { kcal, protein_g, carbs_g, fat_g };
  return gentlerPace(before, average, answers, today) ?? nearerProtein(before, average, answers);
}

/** Losing, and well over: a slower pace is easier to keep than a target that is never met. */
function gentlerPace(before: TargetNumbers, average: Eaten, answers: TargetAnswers, today: string): TargetSuggestion | null {
  if (answers.goal !== "lose" || average.kcal <= before.kcal * (1 + REVIEW_LIMITS.kcalShare)) return null;
  const { maintenanceKcal } = calculateTargets(answers, today);
  const most = Math.min(before.kcal * (1 + REVIEW_LIMITS.kcalShare), maintenanceKcal);
  // To the hundredth first, so a whole number is not lost to 2199.9999; never up past the limit, which the database
  // refuses: 10% more than 1509 is 1659.9, so 1650 and not 1660.
  const kcal = Math.floor(Math.round(most * 100) / 1000) * 10;
  if (kcal < before.kcal + REVIEW_LIMITS.leastKcal) return null;
  return { kind: "pace", before, after: { ...before, kcal, carbs_g: before.carbs_g + Math.round((kcal - before.kcal) / 4) } };
}

/** Halfway between what was eaten and the target. The calories stay; carbs take up the difference. */
function nearerProtein(before: TargetNumbers, average: Eaten, { weightKg, heightCm }: TargetAnswers): TargetSuggestion | null {
  if (average.protein_g >= before.protein_g * REVIEW_LIMITS.proteinShare) return null;
  // Counted on no more than the weight at a BMI of 30, as the targets are.
  const weight = Math.min(weightKg, 30 * (heightCm / 100) ** 2);
  const least = Math.ceil((REVIEW_LIMITS.proteinPerKg * weight) / 5) * 5;
  const protein_g = Math.max(least, Math.round((average.protein_g + before.protein_g) / 2 / 5) * 5);
  if (protein_g >= before.protein_g) return null;
  return { kind: "protein", before, after: { ...before, protein_g, carbs_g: before.carbs_g + before.protein_g - protein_g } };
}
