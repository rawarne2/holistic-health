import { z } from "zod";

import type { FoodAnswer, TrainingAnswer } from "./check-ins";
import { addDaysToKey, type TrainingPlan } from "./plan";
import type { RunKind, RunSplit } from "./runs";
import type { Sex, TargetNumbers } from "./targets";
import type { DistanceUnit } from "./workout";

export const COACH_LIMITS = {
  /** Characters in one message. */
  message: 2000,
  /** Finished messages the model sees, the new one included. */
  history: 12,
  /** Days `get_range` covers at most. */
  rangeDays: 31,
  /** A reply pending longer than this has been lost: it can be asked for again. */
  stuckMs: 180_000,
} as const;

/** After an eating concern, no numbers and no questions about food for this long. */
export const QUIET_HOURS_MS = 24 * 60 * 60_000;

/** Messages that get a fixed, written reply instead of the coach model's. When two fit, the earlier one wins. */
export const COACH_SAFETY = ["emergency", "self_harm", "eating_concern", "pain", "illness", "long_fast", "compensation", "no_food"] as const;
export const CoachSafetySchema = z.enum(COACH_SAFETY);
export type CoachSafety = z.infer<typeof CoachSafetySchema>;

/** Whether `get_range` can cover these days, both counted. */
export const isCoachRange = (from: string, to: string): boolean => from <= to && to < addDaysToKey(from, COACH_LIMITS.rangeDays);

const isTimeZone = (value: string): boolean => {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value });
    return true;
  } catch {
    return false;
  }
};

export const CoachRequestSchema = z.object({
  /** Made by the app, so sending the same message again is still one message. */
  id: z.uuid(),
  text: z.string().trim().min(1).max(COACH_LIMITS.message),
  /** The user's IANA time zone, such as "America/New_York": days are the user's, not the server's. */
  time_zone: z.string().min(1).refine(isTimeZone, "Unknown time zone"),
});
export type CoachRequest = z.infer<typeof CoachRequestSchema>;

/** A `coach_messages` row. A message of yours is always done; its reply starts pending. */
export const CoachMessageSchema = z.object({
  id: z.string(),
  role: z.enum(["user", "coach"]),
  content: z.string(),
  status: z.enum(["done", "pending", "failed"]),
  /** The message a coach row answers; null on yours. */
  reply_to: z.string().nullable(),
  safety: CoachSafetySchema.nullable(),
  created_at: z.string(),
  updated_at: z.string(),
});
export type CoachMessage = z.infer<typeof CoachMessageSchema>;

export type CoachMeal = {
  type: string;
  /** "08:15", the user's local time. */
  time: string;
  items: { name: string; portion: string | null; kcal: number; protein_g: number; carbs_g: number; fat_g: number }[];
};

export type CoachWorkout = {
  name: string;
  time: string;
  minutes: number;
  /** `sets` is ready to read: "3 sets: 8 x 155 lb, 8 x 155 lb, 6 x 155 lb". */
  exercises: { name: string; sets: string }[];
  /** Every exercise is cardio, so it closes a planned run. */
  cardioOnly: boolean;
};

/** A run from the run log. */
export type CoachRun = {
  time: string;
  meters: number;
  seconds: number;
  /** The person's own unit, from their settings. */
  unit: DistanceUnit;
  /** Only when they chose it: until then a run is easy, whatever it was. */
  kind: RunKind | null;
  effort: number | null;
  avg_hr: number | null;
  splits: RunSplit[];
  split_unit: DistanceUnit | null;
};

/** One local day of the log. A day with nothing logged has empty lists. */
export type CoachDay = {
  day: string;
  meals: CoachMeal[];
  workouts: CoachWorkout[];
  runs: CoachRun[];
  /** What they answered when the app asked about this day. */
  said?: { food: FoodAnswer | null; training: TrainingAnswer | null };
};

/** What the coach knows when it answers. */
export type CoachFacts = {
  /** "2026-12-23", with its weekday ("Wednesday") and the local time ("14:15"). */
  today: string;
  weekday: string;
  time: string;
  /** The targets that apply today. */
  targets: (TargetNumbers & { sex: Sex }) | null;
  plan: TrainingPlan;
  /** Today and the seven days before it, oldest first. */
  days: CoachDay[];
};
