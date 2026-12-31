/**
 * A dated plan: every date can differ, up to a race. While it runs it answers for its days in place of the weekly
 * plan, which is not changed and applies again afterwards. `sessionsForDay` asks here first, so nothing that reads
 * the plan needs to know which kind it is. Nothing here may ever look at food, targets or body weight.
 */
import { daysBetween } from "./chart";
import { addDaysToKey, sessionsForDay, weekdayOf, type AwaySession, type DaySession, type PlanSession, type TrainingPlan } from "./plan";
import { METERS_PER, type RunKind } from "./runs";
import type { DistanceUnit } from "./workout";

export const RACE_PLAN_LIMITS = { weeks: 30, name: 100, steps: 300, note: 300, reason: 300, minutes: 600 } as const;

/** What only a dated session has. What is null is not shown. */
export type SessionExtras = {
  run_kind: RunKind | null;
  /** A run planned by time rather than distance. */
  minutes: number | null;
  /** 1 to 10, as on a logged run. */
  effort_low: number | null;
  effort_high: number | null;
  /** "1 mi easy, 3 x 5 min hard with 2 min jog, then easy" */
  steps: string | null;
  /** Why it is there. */
  reason: string | null;
  note: string | null;
  /** The local time it is planned for, "06:30". */
  start_time: string | null;
  /** A workout with fewer sets than usual. */
  lighter: boolean;
};

export const NO_EXTRAS: SessionExtras = {
  run_kind: null,
  minutes: null,
  effort_low: null,
  effort_high: null,
  steps: null,
  reason: null,
  note: null,
  start_time: null,
  lighter: false,
};

export type RacePlan = {
  id: string;
  name: string;
  /** Null for a plan without a race. */
  race_date: string | null;
  race_m: number | null;
  /** Its first and last day, both included. */
  starts_on: string;
  ends_on: string;
  /** The first day it no longer applies, when it was ended early. */
  ended_on: string | null;
  /** The sessions of each date, in order. A date that is not there has none. */
  days: Record<string, PlanSession[]>;
};

/** The first day the weekly plan applies again. */
export const weeklyPlanBack = ({ ends_on, ended_on }: RacePlan): string => {
  const after = addDaysToKey(ends_on, 1);
  return ended_on !== null && ended_on < after ? ended_on : after;
};

const isOn = (race: RacePlan, day: string): boolean => race.starts_on <= day && day < weeklyPlanBack(race);

/** The dated plan that answers for `day`, or null when the weekly plan does. */
export const racePlanOn = (plan: Pick<TrainingPlan, "races">, day: string): RacePlan | null =>
  plan.races?.find((race) => isOn(race, day)) ?? null;

/** The dated plan that runs today, or else the next one to start. */
export function currentRacePlan(plan: Pick<TrainingPlan, "races">, today: string): RacePlan | null {
  const coming = (plan.races ?? []).filter((race) => today < weeklyPlanBack(race) && race.starts_on < weeklyPlanBack(race));
  return coming.sort((a, b) => a.starts_on.localeCompare(b.starts_on))[0] ?? null;
}

/** One Monday-to-Sunday week of a plan, with only the days that are the plan's. */
export type PlanWeek = {
  /** The Monday. */
  start: string;
  /** `away` are the sessions planned for the day and then moved or skipped. */
  days: { day: string; sessions: DaySession[]; away: AwaySession[] }[];
  /** Meters over the planned runs that have a distance. */
  planned_m: number;
};

const metersOf = ({ kind, distance, distance_unit }: PlanSession): number =>
  kind === "run" && distance !== null ? distance * METERS_PER[distance_unit] : 0;

/** Every week of a plan, moved and skipped sessions taken into account. */
export function weeksOf(plan: TrainingPlan, race: RacePlan): PlanWeek[] {
  const weeks: PlanWeek[] = [];
  for (let day = race.starts_on; day < weeklyPlanBack(race); day = addDaysToKey(day, 1)) {
    const start = addDaysToKey(day, 1 - weekdayOf(day));
    if (weeks.at(-1)?.start !== start) weeks.push({ start, days: [], planned_m: 0 });
    weeks.at(-1)!.days.push({ day, ...sessionsForDay(plan, day) });
  }
  return weeks.map((week) => {
    const meters = week.days.flatMap(({ sessions }) => sessions).reduce((sum, { session }) => sum + metersOf(session), 0);
    return { ...week, planned_m: Math.round(meters * 100) / 100 };
  });
}

/** "17 weeks to go", "9 days to go", "Tomorrow", "Today". */
export function timeToGo(today: string, date: string): string {
  const days = daysBetween(today, date);
  if (days === 0) return "Today";
  if (days === 1) return "Tomorrow";
  return days < 14 ? `${days} days to go` : `${Math.floor(days / 7)} weeks to go`;
}

type NewDays = {
  starts_on: string;
  ends_on: string;
  race: { name: string; date: string; meters: number; unit: DistanceUnit } | null;
  /** The week to copy onto every date, Monday first. Null starts with empty days. */
  week: PlanSession[][] | null;
  newKey: () => string;
};

/** The days of a new plan. Every session gets its own key: a move or a skip finds a session by its date and key. */
export function newRacePlanDays({ starts_on, ends_on, race, week, newKey }: NewDays): Record<string, PlanSession[]> {
  const days: Record<string, PlanSession[]> = {};
  for (let day = starts_on; day <= ends_on; day = addDaysToKey(day, 1)) {
    if (race?.date === day) {
      const distance = Math.round((race.meters / METERS_PER[race.unit]) * 100) / 100;
      const extras: SessionExtras = { ...NO_EXTRAS, run_kind: "race" };
      days[day] = [{ key: newKey(), kind: "run", name: race.name, distance, distance_unit: race.unit, exercises: [], extras }];
      continue;
    }
    const copied = (week?.[weekdayOf(day) - 1] ?? []).map((session) => ({ ...session, key: newKey() }));
    if (copied.length > 0) days[day] = copied;
  }
  return days;
}

type NewPlan = Pick<RacePlan, "name" | "starts_on" | "ends_on" | "race_date">;

/** Why a plan cannot be started, or null when it can. */
export function racePlanProblem({ name, starts_on, ends_on, race_date }: NewPlan, today: string): string | null {
  if (name.trim() === "") return "Give the plan a name.";
  if (starts_on < today) return "A plan starts today or later.";
  const length = daysBetween(starts_on, ends_on) + 1;
  if (length < 7) return "A plan needs at least one week.";
  if (length > RACE_PLAN_LIMITS.weeks * 7) return `A plan can be up to ${RACE_PLAN_LIMITS.weeks} weeks long. Start it later, or end it sooner.`;
  if (race_date !== null && (race_date < starts_on || race_date > ends_on)) return "The race has to be on a day of the plan.";
  return null;
}
