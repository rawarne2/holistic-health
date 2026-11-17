import { FoodSchema, PortionSchema, type Food, type Per100, type Portion } from '@hh/shared';

import { supabase } from '@/lib/supabase';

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

export async function foodPortions(foodId: string): Promise<Portion[]> {
  const { data, error } = await supabase
    .from('food_portions')
    .select('label, amount')
    .eq('food_id', foodId)
    .order('position');
  if (error) throw new Error(error.message);
  return PortionSchema.array().parse(data);
}

export type NewFood = Per100 & {
  name: string;
  detail: string | null;
  brand: string | null;
  basis_unit: 'g' | 'ml';
  serving_label: string;
  serving_amount: number;
};

/** Creates a food that belongs to the signed-in user, with its serving as a named portion. */
export async function createFood(input: NewFood): Promise<Food> {
  const { data: sessionData } = await supabase.auth.getSession();
  const userId = sessionData.session?.user.id;
  if (!userId) throw new Error('Please sign in again.');

  const { data, error } = await supabase
    .from('foods')
    .insert({ ...input, owner_id: userId, source: 'manual' })
    .select('id')
    .single();
  if (error) throw new Error(error.message);

  const { error: portionError } = await supabase
    .from('food_portions')
    .insert({ food_id: data.id, label: input.serving_label, amount: input.serving_amount });
  if (portionError) throw new Error(portionError.message);

  return { ...input, id: data.id, source: 'manual', is_mine: true, times_logged: 0, last_logged_at: null };
}
