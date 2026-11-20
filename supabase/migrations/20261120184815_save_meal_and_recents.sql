-- Slice 3: save a whole meal (new or edited) in one transaction, and Recents → Foods.

-- Creates a meal (p_meal_id null) or rewrites an existing one: its time, its label, and all of
-- its items. Runs as the caller, so row-level security decides whose meals can be touched.
create function public.save_meal(
  p_meal_id uuid,
  p_eaten_at timestamptz,
  p_meal_type text,
  p_items jsonb
)
returns uuid
language plpgsql volatile security invoker set search_path = ''
as $$
declare
  meal uuid;
begin
  if coalesce(jsonb_typeof(p_items), '') <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'A meal needs at least one item' using errcode = '22023';
  end if;
  if p_eaten_at > now() + interval '1 minute' then
    raise exception 'Time eaten cannot be in the future' using errcode = '22023';
  end if;

  if p_meal_id is null then
    insert into public.meal_logs (eaten_at, meal_type)
    values (p_eaten_at, p_meal_type)
    returning id into meal;
  else
    update public.meal_logs
       set eaten_at = p_eaten_at, meal_type = p_meal_type
     where id = p_meal_id
    returning id into meal;
    if meal is null then
      raise exception 'Meal not found' using errcode = 'P0002';
    end if;
    delete from public.meal_items where meal_log_id = meal;
  end if;

  insert into public.meal_items (
    meal_log_id, food_id, position, name, detail, brand, amount, basis_unit, portion_label,
    kcal, protein_g, carbs_g, fat_g, numbers_from
  )
  select meal, item.food_id, item.ord - 1, item.name, item.detail, item.brand, item.amount,
         item.basis_unit, item.portion_label, item.kcal, item.protein_g, item.carbs_g, item.fat_g,
         item.numbers_from
    from rows from (
      jsonb_to_recordset(p_items) as (
        food_id uuid, name text, detail text, brand text, amount numeric, basis_unit text,
        portion_label text, kcal numeric, protein_g numeric, carbs_g numeric, fat_g numeric,
        numbers_from text
      )
    ) with ordinality as item(
      food_id, name, detail, brand, amount, basis_unit, portion_label,
      kcal, protein_g, carbs_g, fat_g, numbers_from, ord
    );

  return meal;
end;
$$;

-- my_foods plus the amount and portion you logged most recently, for Recents → Foods.
create function public.recent_foods(max_results integer default 40)
returns table (
  id uuid, name text, detail text, brand text, source text, basis_unit text,
  kcal_per_100 numeric, protein_g_per_100 numeric, carbs_g_per_100 numeric, fat_g_per_100 numeric,
  serving_label text, serving_amount numeric, label_photo_path text,
  is_mine boolean, times_logged bigint, last_logged_at timestamptz,
  last_amount numeric, last_portion_label text
)
language sql stable security invoker set search_path = ''
as $$
  with usage as (
    select mi.food_id, count(*) as times_logged, max(mi.created_at) as last_logged_at
      from public.meal_items mi
     where mi.user_id = (select auth.uid()) and mi.food_id is not null
     group by mi.food_id
  ),
  last_item as (
    select distinct on (mi.food_id) mi.food_id, mi.amount, mi.portion_label
      from public.meal_items mi
     where mi.user_id = (select auth.uid()) and mi.food_id is not null
     order by mi.food_id, mi.created_at desc
  )
  select f.id, f.name, f.detail, f.brand, f.source, f.basis_unit,
         f.kcal_per_100, f.protein_g_per_100, f.carbs_g_per_100, f.fat_g_per_100,
         f.serving_label, f.serving_amount, f.label_photo_path,
         (f.owner_id is not null) as is_mine,
         coalesce(u.times_logged, 0) as times_logged,
         u.last_logged_at,
         li.amount as last_amount,
         li.portion_label as last_portion_label
    from public.foods f
    left join usage u on u.food_id = f.id
    left join last_item li on li.food_id = f.id
   where f.owner_id = (select auth.uid()) or u.food_id is not null
   order by coalesce(u.last_logged_at, f.created_at) desc
   limit least(greatest(max_results, 1), 100);
$$;

revoke execute on function public.save_meal(uuid, timestamptz, text, jsonb) from public, anon;
grant execute on function public.save_meal(uuid, timestamptz, text, jsonb) to authenticated;
revoke execute on function public.recent_foods(integer) from public, anon;
grant execute on function public.recent_foods(integer) to authenticated;
