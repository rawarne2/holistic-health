import {
  EnteredAsSchema,
  FoodSchema,
  isStoreBarcode,
  PortionSchema,
  type ExtraPer100,
  type Food,
  type Per100,
  type Portion,
  type StoredCookedKind,
} from '@hh/shared';
import { z } from 'zod';

import { base64ToBytes } from '@/lib/base64';
import { supabase } from '@/lib/supabase';

/** Label photos, at <user id>/<food id>.jpg. Deleting an account empties your folder. */
export const LABEL_BUCKET = 'labels';

/** Foods matching what was typed: yours first, then foods you have logged, then the shared database. */
export async function searchFoods(query: string): Promise<Food[]> {
  const { data, error } = await supabase.rpc('search_foods', { query });
  if (error) throw new Error(error.message);
  return FoodSchema.array().parse(data);
}

const RecentFoodSchema = FoodSchema.extend({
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

const BARCODE_FOOD_COLUMNS =
  'id, owner_id, name, detail, brand, source, basis_unit, kcal_per_100, protein_g_per_100, carbs_g_per_100, fat_g_per_100, serving_label, serving_amount, label_photo_path, cooked_kind';

const BarcodeFoodRowSchema = FoodSchema.omit({ is_mine: true, times_logged: true, last_logged_at: true }).extend({
  owner_id: z.string().nullable(),
});

/** The food with this (normalized) barcode that you can see: your own first, newest first, then a shared one. */
export async function foodByBarcode(code: string): Promise<Food | null> {
  let query = supabase.from('foods').select(BARCODE_FOOD_COLUMNS).eq('barcode', code);
  // A store's own code means a different product in each store: only your own food counts.
  if (isStoreBarcode(code)) query = query.not('owner_id', 'is', null);
  const { data, error } = await query
    .order('owner_id', { ascending: true, nullsFirst: false })
    .order('created_at', { ascending: false })
    .limit(1);
  if (error) throw new Error(error.message);
  const rows = BarcodeFoodRowSchema.array().parse(data);
  if (rows.length === 0) return null;
  const { owner_id, ...food } = rows[0];
  return { ...food, is_mine: owner_id !== null, times_logged: 0, last_logged_at: null };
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

export type NewFood = Per100 &
  ExtraPer100 & {
    source: 'manual' | 'label';
    name: string;
    detail: string | null;
    brand: string | null;
    basis_unit: 'g' | 'ml';
    serving_label: string;
    serving_amount: number;
    cooked_kind: StoredCookedKind;
    barcode?: string | null;
  };

export async function signedInUserId(): Promise<string> {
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
    cooked_kind: input.cooked_kind,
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
