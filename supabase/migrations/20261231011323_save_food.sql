-- Saves a food of your own (new or edited) with its serving as a named portion and its vitamins and minerals, in one
-- transaction, so a failure leaves nothing behind for a retry to duplicate. Runs as the caller: row-level security
-- and the checks on each table still decide.
--
-- p_food has the columns of foods, per 100 g or ml. An edit never touches the source, the barcode or the label photo,
-- nor the meals the food is in: they hold copies. An empty p_micronutrients means none are known.
create function public.save_food(p_food_id uuid, p_food jsonb, p_micronutrients jsonb)
returns uuid
language plpgsql volatile security invoker set search_path = ''
as $$
declare
  food public.foods := jsonb_populate_record(null::public.foods, p_food);
  saved uuid;
  old_serving text;
begin
  if p_food_id is null then
    insert into public.foods (
      owner_id, source, barcode, name, detail, brand, basis_unit,
      kcal_per_100, protein_g_per_100, carbs_g_per_100, fat_g_per_100,
      fiber_g_per_100, sugar_g_per_100, sat_fat_g_per_100, sodium_mg_per_100,
      serving_label, serving_amount, cooked_kind
    ) values (
      (select auth.uid()), food.source, food.barcode, food.name, food.detail, food.brand, food.basis_unit,
      food.kcal_per_100, food.protein_g_per_100, food.carbs_g_per_100, food.fat_g_per_100,
      food.fiber_g_per_100, food.sugar_g_per_100, food.sat_fat_g_per_100, food.sodium_mg_per_100,
      food.serving_label, food.serving_amount, food.cooked_kind
    )
    returning id into saved;
  else
    -- Shared foods can be read too, so the owner is asked for as well.
    select f.id, f.serving_label into saved, old_serving
      from public.foods f
     where f.id = p_food_id and f.owner_id = (select auth.uid())
       for update;
    if saved is null then
      raise exception 'Food not found' using errcode = 'P0002';
    end if;
    update public.foods
       set name = food.name, detail = food.detail, brand = food.brand, basis_unit = food.basis_unit,
           kcal_per_100 = food.kcal_per_100, protein_g_per_100 = food.protein_g_per_100,
           carbs_g_per_100 = food.carbs_g_per_100, fat_g_per_100 = food.fat_g_per_100,
           fiber_g_per_100 = food.fiber_g_per_100, sugar_g_per_100 = food.sugar_g_per_100,
           sat_fat_g_per_100 = food.sat_fat_g_per_100, sodium_mg_per_100 = food.sodium_mg_per_100,
           serving_label = food.serving_label, serving_amount = food.serving_amount, cooked_kind = food.cooked_kind
     where id = saved;
  end if;

  -- The portion made from the serving follows it. A new food has none yet, and an old one may have missed it.
  update public.food_portions
     set label = food.serving_label, amount = food.serving_amount
   where id = (
     select p.id from public.food_portions p
      where p.food_id = saved and p.label = old_serving
      order by p.position, p.id
      limit 1
   );
  if not found then
    insert into public.food_portions (food_id, label, amount) values (saved, food.serving_label, food.serving_amount);
  end if;

  if coalesce(p_micronutrients, '{}') = '{}' then
    delete from public.food_nutrients where food_id = saved;
  else
    insert into public.food_nutrients (food_id, per_100) values (saved, p_micronutrients)
      on conflict (food_id) do update set per_100 = excluded.per_100;
  end if;

  return saved;
end;
$$;

revoke execute on function public.save_food(uuid, jsonb, jsonb) from public, anon;
grant execute on function public.save_food(uuid, jsonb, jsonb) to authenticated;

-- Deleting a food looks for it in every logged item, to clear it there.
create index meal_items_food_idx on public.meal_items (food_id) where food_id is not null;
