import { FoodSchema, PortionSchema, type ExtraPer100, type Food, type Per100, type Portion } from '@hh/shared';
import { z } from 'zod';

import { base64ToBytes } from '@/lib/base64';
import { supabase } from '@/lib/supabase';

const LABEL_BUCKET = 'labels';

/** Foods matching what was typed: yours first, then foods you have logged, then the shared database. */
export async function searchFoods(query: string): Promise<Food[]> {
  const { data, error } = await supabase.rpc('search_foods', { query });
  if (error) throw new Error(error.message);
  return FoodSchema.array().parse(data);
}

/** Your own foods and foods you have logged, most recently used first. */
export async function myFoods(): Promise<Food[]> {
  const { data, error } = await supabase.rpc('my_foods');
  if (error) throw new Error(error.message);
  return FoodSchema.array().parse(data);
}

const RecentFoodSchema = FoodSchema.extend({
  last_amount: z.number().nullable(),
  last_portion_label: z.string().nullable(),
});
export type RecentFood = z.infer<typeof RecentFoodSchema>;

/** Foods you logged or created, most recently used first, with the portion you last logged. */
export async function recentFoods(): Promise<RecentFood[]> {
  const { data, error } = await supabase.rpc('recent_foods');
  if (error) throw new Error(error.message);
  return RecentFoodSchema.array().parse(data);
}

export async function foodPortions(foodId: string): Promise<Portion[]> {
  const { data, error } = await supabase
    .from('food_portions')
    .select('label, amount')
    .eq('food_id', foodId)
    .order('position');
  if (error) throw new Error(error.message);
  return PortionSchema.array().parse(data);
}

export type NewFood = Per100 &
  ExtraPer100 & {
    source: 'manual' | 'label';
    name: string;
    detail: string | null;
    brand: string | null;
    basis_unit: 'g' | 'ml';
    serving_label: string;
    serving_amount: number;
  };

async function signedInUserId(): Promise<string> {
  const { data } = await supabase.auth.getSession();
  const userId = data.session?.user.id;
  if (!userId) throw new Error('Please sign in again.');
  return userId;
}

/** Creates a food that belongs to the signed-in user, with its serving as a named portion. */
export async function createFood(input: NewFood): Promise<Food> {
  const userId = await signedInUserId();

  const { data, error } = await supabase
    .from('foods')
    .insert({ ...input, owner_id: userId })
    .select('id')
    .single();
  if (error) throw new Error(error.message);

  const { error: portionError } = await supabase
    .from('food_portions')
    .insert({ food_id: data.id, label: input.serving_label, amount: input.serving_amount });
  if (portionError) throw new Error(portionError.message);

  return {
    id: data.id,
    name: input.name,
    detail: input.detail,
    brand: input.brand,
    source: input.source,
    basis_unit: input.basis_unit,
    kcal_per_100: input.kcal_per_100,
    protein_g_per_100: input.protein_g_per_100,
    carbs_g_per_100: input.carbs_g_per_100,
    fat_g_per_100: input.fat_g_per_100,
    serving_label: input.serving_label,
    serving_amount: input.serving_amount,
    label_photo_path: null,
    is_mine: true,
    times_logged: 0,
    last_logged_at: null,
  };
}

/**
 * Stores a food's label photo privately at labels/<user id>/<food id>.jpg and records the path
 * on the food. Returns the path.
 */
export async function saveLabelPhoto(foodId: string, jpegBase64: string): Promise<string> {
  const userId = await signedInUserId();
  const path = `${userId}/${foodId}.jpg`;

  const { error: uploadError } = await supabase.storage
    .from(LABEL_BUCKET)
    .upload(path, base64ToBytes(jpegBase64), { contentType: 'image/jpeg', upsert: true });
  if (uploadError) throw new Error(uploadError.message);

  const { error } = await supabase.from('foods').update({ label_photo_path: path }).eq('id', foodId);
  if (error) throw new Error(error.message);
  return path;
}

/** Short-lived links to label photos, keyed by their storage path. */
export async function labelPhotoUrls(paths: string[]): Promise<Record<string, string>> {
  if (paths.length === 0) return {};
  const { data, error } = await supabase.storage.from(LABEL_BUCKET).createSignedUrls(paths, 60 * 60);
  if (error) throw new Error(error.message);
  const urls: Record<string, string> = {};
  for (const entry of data) {
    if (entry.path && entry.signedUrl && !entry.error) urls[entry.path] = entry.signedUrl;
  }
  return urls;
}
