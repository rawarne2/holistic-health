/**
 * Check-ins: at most one quiet question a day about what may still be missing from the log. Rules only, no AI.
 * Nothing logged never means nothing eaten or done, so this only asks. Nothing here may ever change the plan or
 * the targets: no plan change comes from nutrition data together with answers to prompts.
 */
import { addDaysToKey, openSessions, sessionsForDay, type DaySession, type LoggedForPlan, type PlanSession, type TrainingPlan } from "./plan";

/** Local hours. From `opens` it asks about yesterday, from `evening` about today, and from `quiet` not at all. */
export const CHECK_IN_HOURS = { opens: 8, evening: 20, quiet: 21 } as const;
/** A day with an entry from this hour on is taken as logged. */
const AFTERNOON = 14;
/** The hour food added from the question is dated to: late enough to close it, and about dinner. You can change it. */
export const LATE_ENTRY_HOUR = 18;
/** Food is only asked about when it was logged on this many of the seven days before. */
const FOOD_DAYS = 3;

export const FOOD_ANSWERS = ["nothing_to_add"] as const;
export const TRAINING_ANSWERS = ["still_planned", "not_this_time"] as const;
export type FoodAnswer = (typeof FOOD_ANSWERS)[number];
export type TrainingAnswer = (typeof TRAINING_ANSWERS)[number];

/** A `check_ins` row. */
export type CheckInRow = {
  /** The local day the question was asked, one a day. */
  asked_on: string;
  /** The local day it asks about. */
  day: string;
  asks_food: boolean;
  asks_training: boolean;
  food_answer: FoodAnswer | null;
  training_answer: TrainingAnswer | null;
  dismissed_at: string | null;
};

/** What was logged on one local day: the local hour of each meal, and the workouts in start order. */
export type LoggedDay = { day: string; mealHours: number[]; workouts: LoggedForPlan[] };

export type CheckInInput = {
  today: string;
  /** The local hour now, 0 to 23. */
  hour: number;
  /** Today and at least the eight days before it. */
  days: LoggedDay[];
  plan: TrainingPlan;
  /** The check-ins about today and yesterday. */
  rows: CheckInRow[];
  /** An eating concern in the last 24 hours: nothing about food. */
  quiet: boolean;
};

export type CheckIn = {
  day: string;
  /** Ask about food. */
  food: boolean;
  /** Food is asked about and the day has no entry at all. */
  noFoodAtAll: boolean;
  /** The planned sessions to ask about. */
  sessions: DaySession[];
  /** Not saved yet: save it before showing it. */
  isNew: boolean;
};

const loggedOn = (days: LoggedDay[], day: string): LoggedDay => days.find((d) => d.day === day) ?? { day, mealHours: [], workouts: [] };

function foodIsOpen(days: LoggedDay[], day: string): boolean {
  const before = Array.from({ length: 7 }, (_, i) => loggedOn(days, addDaysToKey(day, -1 - i)));
  if (before.filter((d) => d.mealHours.length > 0).length < FOOD_DAYS) return false;
  return loggedOn(days, day).mealHours.every((hour) => hour < AFTERNOON);
}

/** The day's sessions that are not rest and not logged. Moved and skipped ones are not on the day any more. */
const sessionsOpen = (plan: TrainingPlan, { day, workouts }: LoggedDay): DaySession[] =>
  openSessions(sessionsForDay(plan, day).sessions, workouts).filter(({ session }) => session.kind !== "rest");

/** The question to show now, or null. Each part goes away on its own: answered, or logged after all. */
export function checkInFor({ today, hour, days, plan, rows, quiet }: CheckInInput): CheckIn | null {
  if (hour < CHECK_IN_HOURS.opens || hour >= CHECK_IN_HOURS.quiet) return null;

  const asked = rows.find((row) => row.asked_on === today);
  if (asked) {
    if (asked.dismissed_at) return null;
    const food = asked.asks_food && !asked.food_answer && !quiet && foodIsOpen(days, asked.day);
    const sessions = asked.asks_training && !asked.training_answer ? sessionsOpen(plan, loggedOn(days, asked.day)) : [];
    return food || sessions.length > 0 ? result(asked.day, food, sessions, false) : null;
  }

  const evening = hour >= CHECK_IN_HOURS.evening;
  const day = evening ? today : addDaysToKey(today, -1);
  const about = rows.filter((row) => row.day === day);
  const food = !quiet && !about.some((row) => row.asks_food) && foodIsOpen(days, day);
  // A day that is not over may still have its training to come.
  const sessions = evening || about.some((row) => row.asks_training) ? [] : sessionsOpen(plan, loggedOn(days, day));
  return food || sessions.length > 0 ? result(day, food, sessions, true) : null;

  function result(of: string, foodOpen: boolean, open: DaySession[], isNew: boolean): CheckIn {
    return { day: of, food: foodOpen, noFoodAtAll: foodOpen && loggedOn(days, of).mealHours.length === 0, sessions: open, isNew };
  }
}

/** The next planned session that is not rest, from today to six days on. `logged` is today's workouts. */
export function nextSession(plan: TrainingPlan, today: string, logged: LoggedForPlan[]): { day: string; session: PlanSession } | null {
  for (let i = 0; i <= 6; i++) {
    const day = addDaysToKey(today, i);
    const [first] = sessionsOpen(plan, { day, mealHours: [], workouts: i === 0 ? logged : [] });
    if (first) return { day, session: first.session };
  }
  return null;
}
