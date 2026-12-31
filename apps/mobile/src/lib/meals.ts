import {
  CookedKindSchema,
  EnteredAsSchema,
  mealItemRows,
  MealTypeSchema,
  uniqueMeals,
  type LoggedItem,
  type MealType,
  type TrayItem,
} from '@hh/shared';
import { z } from 'zod';

import { dayKey, dayRange } from '@/lib/day';
import { latestByName } from '@/lib/recents';
import { supabase } from '@/lib/supabase';

export const MealItemSchema = z.object({
  id: z.string(),
  food_id: z.string().nullable(),
  position: z.number(),
  name: z.string(),
  detail: z.string().nullable(),
  brand: z.string().nullable(),
  amount: z.number(),
  basis_unit: z.enum(['g', 'ml']),
  portion_label: z.string().nullable(),
  kcal: z.number(),
  protein_g: z.number(),
  carbs_g: z.number(),
  fat_g: z.number(),
  numbers_from: z.enum(['database', 'label', 'estimate']),
  entered_as: EnteredAsSchema,
  cooked_kind: CookedKindSchema.nullable(),
  is_generic: z.boolean(),
});

const MealSchema = z.object({
  id: z.string(),
  eaten_at: z.string(),
  meal_type: MealTypeSchema,
  meal_items: z.array(MealItemSchema),
});

/** A logged item with no database food behind it (an AI estimate, say), and when it was logged. */
const UnmatchedItemSchema = MealItemSchema.omit({ id: true, position: true }).extend({
  food_id: z.null(),
  created_at: z.string(),
});

export type Meal = z.infer<typeof MealSchema>;
export type MealItem = z.infer<typeof MealItemSchema>;
export type UnmatchedItem = z.infer<typeof UnmatchedItemSchema>;

const MEAL_COLUMNS =
  'id, eaten_at, meal_type, meal_items(id, food_id, position, name, detail, brand, amount, basis_unit, portion_label, kcal, protein_g, carbs_g, fat_g, numbers_from, entered_as, cooked_kind, is_generic)';

const sortItems = (meal: Meal): Meal => ({
  ...meal,
  meal_items: [...meal.meal_items].sort((a, b) => a.position - b.position),
});

/** A Supabase error that keeps its Postgres error code, so callers can tell failures apart. */
export class DbError extends Error {
  constructor(
    message: string,
    readonly code: string | undefined,
  ) {
    super(message);
    this.name = 'DbError';
  }
}

/** `save_meal` raises P0002 when the meal being edited no longer exists (or is not yours). */
export const isMealNotFound = (error: unknown): boolean => error instanceof DbError && error.code === 'P0002';

/**
 * Whether the database refused an item, as it does for a food that is not there: by its policy, or its foreign key. The
 * same codes come without the table's name when a sign-in lapsed for a moment, and then no food at all can be seen.
 */
const isItemRefused = ({ code, message }: { code: string; message: string }): boolean =>
  ['42501', '23503'].includes(code) && message.includes('"meal_items"');

/**
 * The items without their ties to foods that were deleted since they were added, here or on another phone. They carry
 * their own numbers, so they are logged as they are. Null when that is not what is wrong.
 */
async function withoutDeletedFoods(rows: LoggedItem[]): Promise<LoggedItem[] | null> {
  const ids = [...new Set(rows.map((row) => row.food_id))].filter((id) => id !== null);
  const { data, error } = await supabase.from('foods').select('id').in('id', ids);
  if (error || data.length === ids.length) return null;
  const there = new Set(data.map(({ id }) => id));
  return rows.map((row) => (there.has(row.food_id) ? row : { ...row, food_id: null }));
}

/** Creates a meal, or rewrites the meal `mealId` when editing. Returns the meal's id. */
export async function saveMeal(input: {
  mealId: string | null;
  eatenAt: Date;
  mealType: MealType;
  items: TrayItem[];
}): Promise<string> {
  const save = (items: LoggedItem[]) =>
    supabase.rpc('save_meal', {
      p_meal_id: input.mealId,
      p_eaten_at: input.eatenAt.toISOString(),
      p_meal_type: input.mealType,
      p_items: items,
    });
  const rows = mealItemRows(input.items);
  let { data, error } = await save(rows);
  if (error && isItemRefused(error)) {
    const without = await withoutDeletedFoods(rows);
    if (without) ({ data, error } = await save(without));
  }
  if (error) throw new DbError(error.message, error.code);
  return z.string().parse(data);
}

/** The meals eaten on the local calendar day containing `date`, earliest first. */
export async function mealsForDay(date: Date): Promise<Meal[]> {
  const { start, end } = dayRange(date);
  const { data, error } = await supabase
    .from('meal_logs')
    .select(MEAL_COLUMNS)
    .gte('eaten_at', start)
    .lt('eaten_at', end)
    .order('eaten_at');
  if (error) throw new Error(error.message);
  return MealSchema.array().parse(data).map(sortItems);
}

/** A day's meals. Every screen that saves or deletes a meal invalidates ['meals'], which refreshes each day loaded. */
export const mealsQuery = (date: Date) => ({ queryKey: ['meals', dayKey(date)], queryFn: () => mealsForDay(date) });

/**
 * When the entry before a new one was eaten, or null when there is none. Also null when something was eaten
 * later than the new entry: then it fills in an earlier part of the day.
 */
export async function entryBefore(id: string, eatenAt: Date): Promise<string | null> {
  const { data, error } = await supabase
    .from('meal_logs')
    .select('eaten_at')
    .neq('id', id)
    .order('eaten_at', { ascending: false })
    .limit(1);
  if (error) throw new Error(error.message);
  const latest = z.array(z.object({ eaten_at: z.string() })).parse(data)[0]?.eaten_at;
  return latest && new Date(latest) <= eatenAt ? latest : null;
}

/** Your most recent meals, newest first, with repeats of a newer meal left out. */
export async function recentMeals(limit = 40): Promise<Meal[]> {
  const { data, error } = await supabase
    .from('meal_logs')
    .select(MEAL_COLUMNS)
    .order('eaten_at', { ascending: false })
    .limit(limit);
  if (error) throw new Error(error.message);
  return uniqueMeals(MealSchema.array().parse(data).map(sortItems));
}

/**
 * Estimates you logged, without a database food, newest first, one per name. `recent_foods` only returns database
 * foods, so these would otherwise never show in Recents. An item whose food you deleted has none either, but is not an
 * estimate: it stays in its meal and is not offered again.
 */
export async function recentUnmatchedItems(limit = 100): Promise<UnmatchedItem[]> {
  const { data, error } = await supabase
    .from('meal_items')
    .select(
      'food_id, name, detail, brand, amount, basis_unit, portion_label, kcal, protein_g, carbs_g, fat_g, numbers_from, created_at, entered_as, cooked_kind, is_generic',
    )
    .is('food_id', null)
    .eq('numbers_from', 'estimate')
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) throw new Error(error.message);
  return latestByName(UnmatchedItemSchema.array().parse(data));
}

export async function deleteMeal(id: string): Promise<void> {
  const { error } = await supabase.from('meal_logs').delete().eq('id', id);
  if (error) throw new Error(error.message);
}
