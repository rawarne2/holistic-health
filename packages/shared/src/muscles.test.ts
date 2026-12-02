import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import {
  ALL_MUSCLE_IDS,
  countMuscles,
  groupOf,
  isGroupId,
  isMuscleId,
  MUSCLE_GROUPS,
  muscleLabel,
  normalizeMuscles,
  topGroups,
  weekStart,
  type CountedSet,
} from "./muscles";

const set = (main: string | null, secondary: string[] = [], is_warmup = false): CountedSet => ({
  is_warmup,
  main_muscle: main as CountedSet["main_muscle"],
  secondary_muscles: secondary as CountedSet["secondary_muscles"],
});

describe("muscle list", () => {
  it("has 16 groups and 44 detailed muscles, without duplicates", () => {
    expect(Object.keys(MUSCLE_GROUPS)).toHaveLength(16);
    expect(Object.values(MUSCLE_GROUPS).flat()).toHaveLength(44);
    expect(ALL_MUSCLE_IDS).toHaveLength(60);
    expect(new Set(ALL_MUSCLE_IDS).size).toBe(60);
    expect(ALL_MUSCLE_IDS.slice(0, 16)).toEqual(Object.keys(MUSCLE_GROUPS));
  });

  it("knows groups, labels and ids", () => {
    expect(groupOf("rear_delts")).toBe("shoulders");
    expect(groupOf("chest")).toBe("chest");
    expect(muscleLabel("latissimus_dorsi")).toBe("Lats");
    expect(muscleLabel("upper_back")).toBe("Upper back");
    expect(muscleLabel("semitendinosus_semimembranosus")).toBe("Semitendinosus/semimembranosus");
    expect(isMuscleId("mid_chest")).toBe(true);
    expect(isMuscleId("pecs")).toBe(false);
    expect(isGroupId("chest")).toBe(true);
    expect(isGroupId("mid_chest")).toBe(false);
  });

  const migrationDir = fileURLToPath(new URL("../../../supabase/migrations", import.meta.url));
  const file = readdirSync(migrationDir).find((name) => name.endsWith("_workouts.sql"));
  it.skipIf(!file)("matches the list in the workouts migration", () => {
    const sql = readFileSync(join(migrationDir, file!), "utf8");
    const literal = /muscle_ids constant text\[\] := array\[([^\]]*)\]/.exec(sql);
    expect(literal).not.toBeNull();
    const ids = [...literal![1]!.matchAll(/'([a-z_]+)'/g)].map((m) => m[1]);
    expect(ids).toEqual([...ALL_MUSCLE_IDS]);
  });
});

describe("normalizeMuscles", () => {
  it("drops a group beside its detailed muscle, duplicates and unknown names, and caps at 4", () => {
    expect(
      normalizeMuscles("mid_chest", ["upper_chest", "chest", "mid_chest", "front_delts", "triceps_long_head", "rear_delts", "bogus"]),
    ).toEqual({ main: "mid_chest", secondary: ["upper_chest", "front_delts", "triceps_long_head", "rear_delts"] });
  });

  it("replaces a group main by a detailed secondary of the same group", () => {
    expect(normalizeMuscles("shoulders", ["front_delts", "triceps"])).toEqual({ main: "front_delts", secondary: ["triceps"] });
  });

  it("keeps a group main when no detailed muscle of it is present", () => {
    expect(normalizeMuscles("chest", ["triceps"])).toEqual({ main: "chest", secondary: ["triceps"] });
  });

  it("handles no main and an unknown main", () => {
    expect(normalizeMuscles(null, [])).toEqual({ main: null, secondary: [] });
    expect(normalizeMuscles("bogus", ["biceps"])).toEqual({ main: null, secondary: ["biceps"] });
  });
});

describe("countMuscles", () => {
  const bench = (warm = false) => set("mid_chest", ["upper_chest", "triceps_lateral_head"], warm);

  it("counts working sets at both levels and skips warm-ups", () => {
    const counts = countMuscles([bench(), bench(), bench(), bench(true)]);
    expect(counts.groups.chest).toBe(3);
    expect(counts.groups.triceps).toBe(1.5);
    expect(counts.detailed.mid_chest).toBe(3);
    expect(counts.detailed.upper_chest).toBe(1.5);
    expect(counts.detailed.rear_delts).toBe(0);
    expect(counts.unspecified.chest).toBe(0);
  });

  it("counts a group-only exercise as unspecified", () => {
    const counts = countMuscles([set("chest")]);
    expect(counts.groups.chest).toBe(1);
    expect(counts.unspecified.chest).toBe(1);
    expect(counts.detailed.mid_chest).toBe(0);
  });

  it("counts nothing for cardio", () => {
    const counts = countMuscles([set(null)]);
    expect(Object.values(counts.groups).every((n) => n === 0)).toBe(true);
    expect(Object.values(counts.detailed).every((n) => n === 0)).toBe(true);
  });
});

describe("topGroups", () => {
  it("lists trained groups by count, ties in table order, at most n", () => {
    const counts = countMuscles([bench(), bench(), set("biceps_short_head"), set("front_delts")]);
    expect(topGroups(counts, 2)).toEqual(["chest", "shoulders"]);
    expect(topGroups(counts, 10)).toEqual(["chest", "shoulders", "biceps", "triceps"]);
  });

  function bench() {
    return set("mid_chest", ["upper_chest", "triceps_lateral_head"]);
  }
});

describe("weekStart", () => {
  it("is the Monday 00:00 local time on or before the date", () => {
    expect(weekStart(new Date(2026, 11, 6, 23, 59))).toEqual(new Date(2026, 10, 30, 0, 0));
    expect(weekStart(new Date(2026, 11, 7, 0, 0))).toEqual(new Date(2026, 11, 7, 0, 0));
  });
});
