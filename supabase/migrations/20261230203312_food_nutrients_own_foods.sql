-- A person's own foods carry vitamins and minerals too: they may write the row of a food they own, never of a shared one.

-- Whether per_100 is what the app reads: an object of amounts, each under a key that ends with its unit, such as
-- "calcium_mg", none below 0 or heavier than the 100 g of food it is in. An unknown one is left out, so null is refused.
-- A check constraint cannot look inside an object by itself. isPossiblePer100 in packages/shared checks the same.
create function public.food_nutrients_valid(per_100 jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select case
    when jsonb_typeof(per_100) <> 'object' or length(per_100::text) > 4000 then false
    else (
      select coalesce(bool_and(
        case
          when jsonb_typeof(n.value) <> 'number' then false
          when n.key ~ '^[a-z][a-z0-9_]{0,40}_mg$' then n.value::numeric between 0 and 100000
          when n.key ~ '^[a-z][a-z0-9_]{0,40}_mcg$' then n.value::numeric between 0 and 100000000
          else false
        end
      ), true)
      from jsonb_each(per_100) n
    )
  end
$$;

-- The check runs as whoever writes the row.
revoke execute on function public.food_nutrients_valid(jsonb) from public, anon;
grant execute on function public.food_nutrients_valid(jsonb) to authenticated, service_role;

alter table public.food_nutrients
  add constraint food_nutrients_per_100_valid check (public.food_nutrients_valid(per_100));

create policy "food_nutrients_insert_own_food" on public.food_nutrients
  for insert to authenticated
  with check (exists (select 1 from public.foods f where f.id = food_id and f.owner_id = (select auth.uid())));

create policy "food_nutrients_update_own_food" on public.food_nutrients
  for update to authenticated
  using (exists (select 1 from public.foods f where f.id = food_id and f.owner_id = (select auth.uid())))
  with check (exists (select 1 from public.foods f where f.id = food_id and f.owner_id = (select auth.uid())));

create policy "food_nutrients_delete_own_food" on public.food_nutrients
  for delete to authenticated
  using (exists (select 1 from public.foods f where f.id = food_id and f.owner_id = (select auth.uid())));

grant insert, update, delete on public.food_nutrients to authenticated;
