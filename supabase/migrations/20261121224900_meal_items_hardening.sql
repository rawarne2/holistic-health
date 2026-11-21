-- Meal items can only join your own meals and reference foods you can see,
-- and their numbers can never be negative.

-- Foreign keys ignore row-level security, so without these checks a user could
-- add an item to someone else's meal or point an item at someone else's private food.
-- The subqueries run under the caller's row-level security.
drop policy "meal_items_own" on public.meal_items;

create policy "meal_items_own" on public.meal_items
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.meal_logs l
       where l.id = meal_log_id and l.user_id = (select auth.uid())
    )
    and (food_id is null or exists (select 1 from public.foods f where f.id = food_id))
  );

alter table public.meal_items
  add constraint meal_items_name_check check (length(trim(name)) >= 1),
  add constraint meal_items_protein_g_check check (protein_g >= 0),
  add constraint meal_items_carbs_g_check check (carbs_g >= 0),
  add constraint meal_items_fat_g_check check (fat_g >= 0),
  add constraint meal_items_fiber_g_check check (fiber_g is null or fiber_g >= 0),
  add constraint meal_items_sugar_g_check check (sugar_g is null or sugar_g >= 0),
  add constraint meal_items_sat_fat_g_check check (sat_fat_g is null or sat_fat_g >= 0),
  add constraint meal_items_sodium_mg_check check (sodium_mg is null or sodium_mg >= 0);

-- Items saved in one meal share created_at, so break ties by position: the last
-- item in the meal wins, the same order the meal shows them in.
create or replace function public.recent_foods(max_results integer default 40)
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
     order by mi.food_id, mi.created_at desc, mi.position desc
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

revoke execute on function public.recent_foods(integer) from public, anon;
grant execute on function public.recent_foods(integer) to authenticated;
