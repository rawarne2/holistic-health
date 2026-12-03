import { ALL_MUSCLE_IDS, ConfidenceSchema, groupOf, isMuscleId, normalizeMuscles, type MuscleId } from "@hh/shared";
import { z } from "zod";
import type { TokenUsage } from "./pricing";

/** One exercise from the seeded library, with the dataset's coarse muscle fields. */
export type MuscleInput = {
  id: string;
  name: string;
  equipment: string;
  body_part: string;
  target: string;
  secondary_muscles: string[];
  group_main: MuscleId | null;
};

/** What the model returns. Muscle names are plain strings here and are checked afterwards. */
export const MuscleAnswerSchema = z.object({
  exercises: z.array(
    z.object({
      id: z.string().describe("The exercise id from the list."),
      main: z.string().nullable().describe("The main detailed muscle id, or null for cardio."),
      secondary: z.array(z.string()).describe("Up to four detailed muscle ids."),
      confidence: ConfidenceSchema,
    }),
  ),
});
export type MuscleAnswer = z.infer<typeof MuscleAnswerSchema>;

export type CheckedMuscles = {
  id: string;
  main: MuscleId | null;
  secondary: MuscleId[];
  confidence: "low" | "medium" | "high";
  review: boolean;
  reason: string | null;
  fallback: boolean;
};

export type MusclesFailureReason = "refusal" | "truncated" | "unparseable";

/** The model answered, but not with muscles we can use. `usage` is the tokens that answer still cost, when known. */
export class MusclesFailedError extends Error {
  constructor(
    readonly reason: MusclesFailureReason,
    readonly usage?: TokenUsage,
  ) {
    super(`Muscle assignment failed: ${reason}`);
    this.name = "MusclesFailedError";
  }
}

/** The allowed ids, then one line per exercise: `id | name | equipment | body part | target | secondary | group`. */
export function musclesPrompt(batch: MuscleInput[]): string {
  const lines = batch.map((exercise) =>
    [
      exercise.id,
      exercise.name,
      exercise.equipment,
      `body part: ${exercise.body_part}`,
      `target: ${exercise.target}`,
      `secondary: ${exercise.secondary_muscles.join(", ") || "none"}`,
      `group: ${exercise.group_main ?? "none"}`,
    ].join(" | "),
  );
  return `Allowed muscle ids: ${ALL_MUSCLE_IDS.join(", ")}\n\nExercises:\n${lines.join("\n")}`;
}

const isCardio = (input: MuscleInput) => input.body_part.trim().toLowerCase() === "cardio";

/**
 * Checks one model answer. A good answer is kept (its secondary list cleaned); one that is missing,
 * names an unknown id, or has no main for a non-cardio exercise falls back to the dataset's own
 * muscles. A kept answer is flagged for review on low confidence or a main outside the target's group.
 */
export function checkAssignment(
  input: MuscleInput,
  answer: MuscleAnswer["exercises"][number] | undefined,
  groupSecondary: MuscleId[],
): CheckedMuscles {
  const confidence = answer?.confidence ?? "low";
  const fallback = (reason: string): CheckedMuscles => {
    const { main, secondary } = normalizeMuscles(input.group_main, groupSecondary);
    return { id: input.id, main, secondary, confidence, review: true, reason, fallback: true };
  };

  if (!answer) return fallback("no answer");

  if (isCardio(input)) {
    if (answer.main !== null) return fallback("cardio has no main muscle");
    const { secondary } = normalizeMuscles(null, answer.secondary);
    return { id: input.id, main: null, secondary, confidence, review: confidence === "low", reason: confidence === "low" ? "low confidence" : null, fallback: false };
  }

  if (answer.main === null) return fallback("no main muscle");
  if (!isMuscleId(answer.main)) return fallback("unknown muscle id");

  const { main, secondary } = normalizeMuscles(answer.main, answer.secondary);
  if (main === null) return fallback("unknown muscle id");

  const target = input.group_main === null ? null : groupOf(input.group_main);
  const outside = target !== null && groupOf(main) !== target;
  const reason = outside ? "main outside target group" : confidence === "low" ? "low confidence" : null;
  return { id: input.id, main, secondary, confidence, review: reason !== null, reason, fallback: false };
}
