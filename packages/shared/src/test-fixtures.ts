import type { MatchCandidate } from "./index";

/** A scrambled-egg candidate, changed by `overrides`. For tests only. */
export const candidate = (overrides: Partial<MatchCandidate> = {}): MatchCandidate => ({
  id: "egg",
  name: "Egg",
  detail: "whole, cooked, scrambled",
  brand: null,
  source: "usda_sr_legacy",
  basis_unit: "g",
  kcal_per_100: 149,
  protein_g_per_100: 10,
  carbs_g_per_100: 1.6,
  fat_g_per_100: 11,
  serving_label: null,
  serving_amount: null,
  label_photo_path: null,
  cooked_kind: null,
  is_mine: false,
  times_logged: 0,
  last_logged_at: null,
  score: 0.9,
  portions: [{ label: "1 large", amount: 61 }],
  ...overrides,
});
