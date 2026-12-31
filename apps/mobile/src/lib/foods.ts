import {
  EnteredAsSchema,
  FoodSchema,
  isStoreBarcode,
  PortionSchema,
  type Food,
  type Portion,
} from '@hh/shared';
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

export const RecentFoodSchema = FoodSchema.extend({
  last_amount: z.number().nullable(),
  last_portion_label: z.string().nullable(),
  last_entered_as: EnteredAsSchema.nullable(),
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

/** What a food is, for reading `foods` itself rather than through a function. */
export const FOOD_COLUMNS =
  'id, owner_id, name, detail, brand, source, basis_unit, kcal_per_100, protein_g_per_100, carbs_g_per_100, fat_g_per_100, serving_label, serving_amount, label_photo_path, cooked_kind';

const FoodRowSchema = FoodSchema.omit({ is_mine: true, times_logged: true, last_logged_at: true }).extend({
  owner_id: z.string().nullable(),
});

/** A row of FOOD_COLUMNS as a food. How often it was logged is not in it. */
export function foodFromRow(row: unknown): Food {
  const { owner_id, ...food } = FoodRowSchema.parse(row);
  return { ...food, is_mine: owner_id !== null, times_logged: 0, last_logged_at: null };
}

/** The food with this (normalized) barcode that you can see: your own first, newest first, then a shared one. */
export async function foodByBarcode(code: string): Promise<Food | null> {
  let query = supabase.from('foods').select(FOOD_COLUMNS).eq('barcode', code);
  // A store's own code means a different product in each store: only your own food counts.
  if (isStoreBarcode(code)) query = query.not('owner_id', 'is', null);
  const { data, error } = await query
    .order('owner_id', { ascending: true, nullsFirst: false })
    .order('created_at', { ascending: false })
    .limit(1);
  if (error) throw new Error(error.message);
  return data.length > 0 ? foodFromRow(data[0]) : null;
}

const LookupReplySchema = z.object({ status: z.enum(['found', 'not_found', 'unavailable']) });
type LookupStatus = z.infer<typeof LookupReplySchema>['status'];

/** Asks the barcode-lookup Edge Function to fetch the product from Open Food Facts and save it. */
export async function lookupBarcode(code: string): Promise<LookupStatus> {
  const { data, error } = await supabase.functions.invoke('barcode-lookup', { body: { barcode: code } });
  if (error) return 'unavailable';
  const parsed = LookupReplySchema.safeParse(data);
  return parsed.success ? parsed.data.status : 'unavailable';
}

export type BarcodeOutcome = { status: 'found'; food: Food } | { status: 'not_found' } | { status: 'unavailable' };

/** Our database first; on a miss, Open Food Facts through the Edge Function, then read the saved food back. */
export async function findFoodByBarcode(code: string): Promise<BarcodeOutcome> {
  const known = await foodByBarcode(code);
  if (known) return { status: 'found', food: known };
  // Open Food Facts cannot know a store's own code; go straight to the label scan.
  if (isStoreBarcode(code)) return { status: 'not_found' };
  const status = await lookupBarcode(code);
  if (status !== 'found') return { status };
  const saved = await foodByBarcode(code);
  return saved ? { status: 'found', food: saved } : { status: 'unavailable' };
}

export async function signedInUserId(): Promise<string> {
  const { data } = await supabase.auth.getSession();
  const userId = data.session?.user.id;
  if (!userId) throw new Error('Please sign in again.');
  return userId;
}

/**
 * Stores a food's label photo privately at labels/<user id>/<food id>.jpg and records the path
 * on the food. Returns the path. Without that record nothing would ever delete the photo, so then it is not kept.
 */
export async function saveLabelPhoto(foodId: string, jpegBase64: string): Promise<string> {
  const userId = await signedInUserId();
  const path = `${userId}/${foodId}.jpg`;

  const { error: uploadError } = await supabase.storage
    .from(LABEL_BUCKET)
    .upload(path, base64ToBytes(jpegBase64), { contentType: 'image/jpeg', upsert: true });
  if (uploadError) throw new Error(uploadError.message);

  const { data, error } = await supabase.from('foods').update({ label_photo_path: path }).eq('id', foodId).select('id');
  // No row: the food was deleted while the photo was uploading.
  if (error || data.length === 0) {
    await removeLabelPhoto(path);
    throw new Error(error?.message ?? 'This food is no longer in your foods.');
  }
  return path;
}

/** Deletes a label photo. False when it could not be, so it is still stored. One that is already gone counts as deleted. */
export async function removeLabelPhoto(path: string): Promise<boolean> {
  try {
    const { error } = await supabase.storage.from(LABEL_BUCKET).remove([path]);
    return !error;
  } catch {
    return false;
  }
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
