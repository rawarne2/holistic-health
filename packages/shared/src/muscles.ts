/** The fixed muscle list: 16 groups, each a rollup of its detailed muscles (44 in all). */
export const MUSCLE_GROUPS = {
  chest: ["upper_chest", "mid_chest", "lower_chest", "serratus"],
  shoulders: ["front_delts", "side_delts", "rear_delts", "rotator_cuff"],
  biceps: ["biceps_long_head", "biceps_short_head", "brachialis"],
  triceps: ["triceps_long_head", "triceps_lateral_head", "triceps_medial_head"],
  forearms: ["wrist_flexors", "wrist_extensors", "brachioradialis"],
  lats: ["latissimus_dorsi", "teres_major"],
  upper_back: ["rhomboids", "mid_traps"],
  traps: ["upper_traps", "lower_traps"],
  lower_back: ["spinal_erectors"],
  abs: ["upper_abs", "lower_abs", "obliques", "transverse_abs"],
  glutes: ["glute_max", "glute_med", "glute_min"],
  quads: ["rectus_femoris", "vastus_lateralis", "vastus_medialis"],
  hamstrings: ["biceps_femoris", "semitendinosus_semimembranosus"],
  calves: ["gastrocnemius", "soleus", "tibialis_anterior"],
  hips: ["adductors", "abductors", "hip_flexors"],
  neck: ["neck_flexors", "neck_extensors"],
} as const;

export type MuscleGroupId = keyof typeof MUSCLE_GROUPS;
export type DetailedMuscleId = (typeof MUSCLE_GROUPS)[MuscleGroupId][number];
export type MuscleId = MuscleGroupId | DetailedMuscleId;

const GROUP_IDS = Object.keys(MUSCLE_GROUPS) as MuscleGroupId[];
const DETAILED_IDS: DetailedMuscleId[] = GROUP_IDS.flatMap((group) => [...MUSCLE_GROUPS[group]]);

/** Groups first, then detailed muscles, in table order. */
export const ALL_MUSCLE_IDS: readonly MuscleId[] = [...GROUP_IDS, ...DETAILED_IDS];

const ID_SET = new Set<string>(ALL_MUSCLE_IDS);
const GROUP_OF = new Map<MuscleId, MuscleGroupId>([
  ...GROUP_IDS.map((group): [MuscleId, MuscleGroupId] => [group, group]),
  ...GROUP_IDS.flatMap((group) => MUSCLE_GROUPS[group].map((id): [MuscleId, MuscleGroupId] => [id, group])),
]);

export const isMuscleId = (x: string): x is MuscleId => ID_SET.has(x);
export const isGroupId = (id: MuscleId): id is MuscleGroupId => GROUP_OF.get(id) === id;
export const groupOf = (id: MuscleId): MuscleGroupId => GROUP_OF.get(id)!;

const LABEL_OVERRIDES: Partial<Record<MuscleId, string>> = {
  latissimus_dorsi: "Lats",
  semitendinosus_semimembranosus: "Semitendinosus/semimembranosus",
};

/** "rear_delts" -> "Rear delts"; "latissimus_dorsi" -> "Lats". */
export function muscleLabel(id: MuscleId): string {
  const override = LABEL_OVERRIDES[id];
  if (override) return override;
  const words = id.replace(/_/g, " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

const MAX_SECONDARY = 4;

/**
 * Cleans an exercise's muscles: unknown names and duplicates go; a group is dropped when a detailed
 * muscle of that group is present (never both); a group main is replaced by the first detailed
 * secondary muscle of its group; at most 4 secondary muscles.
 */
export function normalizeMuscles(main: string | null, secondary: string[]): { main: MuscleId | null; secondary: MuscleId[] } {
  let mainId: MuscleId | null = main !== null && isMuscleId(main) ? main : null;
  let rest: MuscleId[] = [...new Set(secondary)].filter((id): id is MuscleId => isMuscleId(id) && id !== mainId);

  if (mainId !== null && isGroupId(mainId)) {
    const group = mainId;
    const detailed = rest.find((id) => !isGroupId(id) && groupOf(id) === group);
    if (detailed) {
      mainId = detailed;
      rest = rest.filter((id) => id !== detailed);
    }
  }

  const detailedGroups = new Set<MuscleGroupId>();
  for (const id of [mainId, ...rest]) if (id !== null && !isGroupId(id)) detailedGroups.add(groupOf(id));
  rest = rest.filter((id) => !(isGroupId(id) && detailedGroups.has(id)));

  return { main: mainId, secondary: rest.slice(0, MAX_SECONDARY) };
}

export type CountedSet = { is_warmup: boolean; main_muscle: MuscleId | null; secondary_muscles: MuscleId[] };

export type MuscleCounts = {
  groups: Record<MuscleGroupId, number>;
  detailed: Record<DetailedMuscleId, number>;
  unspecified: Record<MuscleGroupId, number>;
};

const zeros = <K extends string>(keys: readonly K[]) => Object.fromEntries(keys.map((key) => [key, 0])) as Record<K, number>;

/**
 * Working sets per muscle at both levels. Per set, the main muscle counts 1 and each secondary 1/2.
 * A detailed muscle gets its share; a group gets the largest share among this set's muscles in it.
 * A group-only muscle also counts under `unspecified`. Warm-ups count nothing.
 */
export function countMuscles(sets: CountedSet[]): MuscleCounts {
  const counts: MuscleCounts = { groups: zeros(GROUP_IDS), detailed: zeros(DETAILED_IDS), unspecified: zeros(GROUP_IDS) };
  for (const set of sets) {
    if (set.is_warmup) continue;
    const shares = new Map<MuscleId, number>();
    const give = (id: MuscleId, share: number) => shares.set(id, Math.max(shares.get(id) ?? 0, share));
    if (set.main_muscle !== null) give(set.main_muscle, 1);
    for (const id of set.secondary_muscles) give(id, 0.5);

    const groupShare = new Map<MuscleGroupId, number>();
    for (const [id, share] of shares) {
      const group = groupOf(id);
      groupShare.set(group, Math.max(groupShare.get(group) ?? 0, share));
      if (isGroupId(id)) counts.unspecified[id] += share;
      else counts.detailed[id] += share;
    }
    for (const [group, share] of groupShare) counts.groups[group] += share;
  }
  return counts;
}

/** The up-to-n trained groups with the most sets; ties keep table order. */
export function topGroups(counts: MuscleCounts, n: number): MuscleGroupId[] {
  return GROUP_IDS.filter((group) => counts.groups[group] > 0)
    .sort((a, b) => counts.groups[b] - counts.groups[a])
    .slice(0, n);
}

/** Monday 00:00 local time on or before `now`. */
export function weekStart(now: Date): Date {
  const daysSinceMonday = (now.getDay() + 6) % 7;
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() - daysSinceMonday, 0, 0, 0, 0);
}
