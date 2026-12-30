-- Vitamins and minerals of foods, per 100 g or 100 ml. One row for a food that has any, with only the nutrients its
-- source lists: one that is not in per_100 is unknown, never zero. The keys, such as "calcium_mg", and their units
-- are MICRONUTRIENTS in packages/shared/src/micronutrients.ts. Fiber, saturated fat and sodium stay in foods.
-- A table of its own, so foods and its search indexes are not rewritten and every search reads as little as before.
create table public.food_nutrients (
  food_id uuid primary key references public.foods (id) on delete cascade,
  per_100 jsonb not null constraint food_nutrients_object check (jsonb_typeof(per_100) = 'object')
);

alter table public.food_nutrients enable row level security;

-- As foods: shared ones and your own. The subquery runs under the caller's row-level security.
create policy "food_nutrients_select_visible_food" on public.food_nutrients
  for select to authenticated
  using (exists (select 1 from public.foods f where f.id = food_id));

-- Nobody writes here from the app. Only the USDA backfill does, with the secret key.
revoke all on public.food_nutrients from anon, authenticated;
grant select on public.food_nutrients to authenticated;
grant select, insert, update, delete on public.food_nutrients to service_role;
