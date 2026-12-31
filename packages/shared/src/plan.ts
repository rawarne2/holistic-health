import type { Exercise } from "./exercise";
import { racePlanOn, type RacePlan, type SessionExtras } from "./race-plan";
import { METERS_PER } from "./runs";
import { targetForDay } from "./targets";
import type { DistanceUnit, PlannedSets, SetValues } from "./workout";

export const PLAN_LIMITS = { sessionsPerDay: 2, exercises: 30, sets: 20, reps: 100, name: 100, distance: 500 } as const;

export const SESSION_KINDS = ["workout", "run", "activity", "rest"] as const;
export type SessionKind = (typeof SESSION_KINDS)[number];

export type PlanExercise = PlannedSets & { exercise: Exercise };

export type PlanSession = {
  key: string;
  kind: SessionKind;
  name: string;
  distance: number | null;
  distance_unit: DistanceUnit;
  exercises: PlanExercise[];
  /** Only a session of a dated plan has them. */
  extras?: SessionExtras;
};

/** One version of the week. `days[0]` is Monday; each day lists its sessions in order. */
export type PlanVersion = { effective_from: string; days: PlanSession[][] };

/** A one-off change to the session planned for `date`: moved to another day, or skipped (`moved_to` null). */
export type PlanChange = { date: string; session_key: string; moved_to: string | null };

/** The weekly plan's versions, the one-off changes, and the dated plans, which come first on their own days. */
export type TrainingPlan = { versions: PlanVersion[]; changes: PlanChange[]; races?: RacePlan[] };

export const emptyWeek = (): PlanSession[][] => Array.from({ length: 7 }, () => []);

/** A day key as UTC midnight plus `days`, so no time zone or clock change is involved. */
const utcDay = (day: string, days = 0): Date => {
  const [year, month, date] = day.split("-").map(Number);
  return new Date(Date.UTC(year!, month! - 1, date! + days));
};

/** 1 Monday to 7 Sunday. */
export function weekdayOf(day: string): number {
  return ((utcDay(day).getUTCDay() + 6) % 7) + 1;
}

export function addDaysToKey(day: string, days: number): string {
  return utcDay(day, days).toISOString().slice(0, 10);
}

/** A session as a day shows it. `plannedFor` is the day the plan has it on; it differs from the day when moved. */
export type DaySession = { session: PlanSession; plannedFor: string };

/** The sessions the plan has on `day`, before any one-off change. */
function plannedOn(plan: TrainingPlan, day: string): PlanSession[] {
  const race = racePlanOn(plan, day);
  // A dated plan with nothing on a day means nothing, not the weekly plan's.
  if (race) return race.days[day] ?? [];
  return targetForDay(plan.versions, day)?.days[weekdayOf(day) - 1] ?? [];
}

/** A session the plan has on a day that was then moved to `movedTo`, or skipped (null). */
export type AwaySession = { session: PlanSession; movedTo: string | null };

/** `sessions` are the day's; `away` are the ones planned for this day and then moved or skipped. Rest stays where it is. */
export function sessionsForDay(plan: TrainingPlan, day: string): { sessions: DaySession[]; away: AwaySession[] } {
  const sessions: DaySession[] = [];
  const away: AwaySession[] = [];
  for (const session of plannedOn(plan, day)) {
    const change =
      session.kind === "rest" ? undefined : plan.changes.find((c) => c.date === day && c.session_key === session.key);
    if (change) away.push({ session, movedTo: change.moved_to });
    else sessions.push({ session, plannedFor: day });
  }
  const arrived = plan.changes
    .filter((c) => c.moved_to === day)
    .sort((a, b) => a.date.localeCompare(b.date))
    .flatMap((c): DaySession[] => {
      const session = plannedOn(plan, c.date).find((s) => s.key === c.session_key && s.kind !== "rest");
      return session ? [{ session, plannedFor: c.date }] : [];
    });
  if (arrived.length === 0) return { sessions, away };
  return { sessions: [...sessions.filter((s) => s.session.kind !== "rest"), ...arrived], away };
}

/** Something logged on a day, as the plan sees it. `run` is set for a run from the run log. */
export type LoggedForPlan = { name: string | null; cardioOnly: boolean; run?: { meters: number } };

/** A run from the run log, as the plan sees it. It has no name: the distance tells which planned run it closes. */
export const runForPlan = (meters: number): LoggedForPlan => ({ name: null, cardioOnly: false, run: { meters } });

const sameName = (a: string | null, b: string): boolean => a?.trim().toLowerCase() === b.trim().toLowerCase();

const plannedMeters = ({ distance, distance_unit }: PlanSession): number | null =>
  distance === null ? null : distance * METERS_PER[distance_unit];

/**
 * The session each logged entry closes, or null for one that closes none. An entry closes one session at most, and a
 * session is closed once. A run and a lift never stand in for each other. Rest is never closed: see `openSessions`.
 */
export function closedBy(sessions: DaySession[], logged: LoggedForPlan[]): (DaySession | null)[] {
  const closed: (DaySession | null)[] = logged.map(() => null);
  const isOpen = (session: DaySession): boolean => !closed.includes(session);
  const plannedRuns = sessions.filter(({ session }) => session.kind === "run");

  // Each run and planned run, the nearest distances first; a planned run without a distance comes last.
  const pairs = logged.flatMap(({ run }, index) =>
    run
      ? plannedRuns.map((planned) => {
          const meters = plannedMeters(planned.session);
          return { index, planned, off: meters === null ? Infinity : Math.abs(meters - run.meters) };
        })
      : [],
  );
  // Compared rather than subtracted: Infinity less Infinity is not a number.
  for (const { index, planned } of pairs.sort((a, b) => (a.off === b.off ? 0 : a.off < b.off ? -1 : 1))) {
    if (closed[index] === null && isOpen(planned)) closed[index] = planned;
  }

  /** Each entry that has closed nothing yet closes the first open session it matches, if any. */
  const pass = (matches: (session: PlanSession, entry: LoggedForPlan) => boolean): void =>
    logged.forEach((entry, index) => {
      closed[index] ??= sessions.find((planned) => isOpen(planned) && matches(planned.session, entry)) ?? null;
    });
  if (plannedRuns.length === 0) pass(({ kind }, { run }) => run !== undefined && kind === "activity");
  pass(
    ({ kind, name }, entry) =>
      !entry.run && kind !== "rest" && (kind !== "run" || entry.cardioOnly) && sameName(entry.name, name),
  );
  // A workout named after a session that a run closed was that session: it does not go on to close another.
  const taken = logged.flatMap(({ run }, index) => (run && closed[index] ? [closed[index].session.name] : []));
  const isFree = ({ run, name }: LoggedForPlan): boolean => !run && !taken.some((one) => sameName(name, one));
  pass(({ kind }, entry) => isFree(entry) && kind === (entry.cardioOnly ? "run" : "workout"));
  pass(({ kind }, entry) => isFree(entry) && kind === "activity");
  return closed;
}

/** The day's sessions that nothing logged closes yet, in order. Rest is open only while nothing at all is logged. */
export function openSessions(sessions: DaySession[], logged: LoggedForPlan[]): DaySession[] {
  const closed = closedBy(sessions, logged);
  return sessions.filter((planned) => (planned.session.kind === "rest" ? logged.length === 0 : !closed.includes(planned)));
}

/** The days a session can move to from `today`: after today, before it comes round again. */
export function moveDays(plannedFor: string, today: string): string[] {
  const last = addDaysToKey(plannedFor, 6);
  const days: string[] = [];
  for (let day = addDaysToKey(today, 1); day <= last; day = addDaysToKey(day, 1)) days.push(day);
  return days;
}

/** A day after any version, so `targetForDay` picks the newest. */
const LAST_DAY = "9999-12-31";

/**
 * The week being edited: the newest version's days, even if it starts after today (saved before flying west).
 * Saving drops any later version, so building on an older one would lose it.
 */
export function currentWeek(plan: TrainingPlan): PlanSession[][] {
  return targetForDay(plan.versions, LAST_DAY)?.days ?? emptyWeek();
}

/** The week to save when `weekday`'s sessions change: the current week with that day replaced. */
export function weekWithDay(plan: TrainingPlan, weekday: number, sessions: PlanSession[]): PlanSession[][] {
  return currentWeek(plan).map((day, i) => (i === weekday - 1 ? sessions : day));
}

/** The versions once `saved` is stored: it replaces its own day's version and any later one. Newest first. */
export function versionsAfterSave(versions: PlanVersion[], saved: PlanVersion): PlanVersion[] {
  const older = versions.filter((v) => v.effective_from < saved.effective_from);
  return [saved, ...older.sort((a, b) => b.effective_from.localeCompare(a.effective_from))];
}

/** A logged workout's exercises as a plan: working sets counted, and the rep range done. */
export function planFromWorkout(exercises: { exercise: Exercise; sets: SetValues[] }[]): PlanExercise[] {
  return exercises.slice(0, PLAN_LIMITS.exercises).map(({ exercise, sets }) => {
    const working = sets.filter((set) => !set.is_warmup);
    const reps = working.flatMap((set) => (set.reps !== null && set.reps >= 1 ? [Math.min(set.reps, PLAN_LIMITS.reps)] : []));
    const counted = exercise.kind === "weight_reps" || exercise.kind === "bodyweight";
    const ranged = counted && reps.length > 0 && reps.length === working.length;
    return {
      exercise,
      sets: Math.min(PLAN_LIMITS.sets, Math.max(1, working.length)),
      reps_min: ranged ? Math.min(...reps) : null,
      reps_max: ranged ? Math.max(...reps) : null,
    };
  });
}

/** "Push day · 5 exercises", "Easy run · 5 mi", "Easy run · 40 min", "Yoga", "Rest day". */
export function sessionSummary(session: PlanSession): string {
  const { kind, name, distance, distance_unit, exercises, extras } = session;
  if (kind === "rest") return "Rest day";
  if (kind === "run" && distance !== null) return `${name} · ${Math.round(distance * 100) / 100} ${distance_unit}`;
  if (kind === "run" && extras?.minutes) return `${name} · ${extras.minutes} min`;
  if (kind === "workout" && exercises.length > 0) {
    return `${name} · ${exercises.length} ${exercises.length === 1 ? "exercise" : "exercises"}`;
  }
  return name;
}
