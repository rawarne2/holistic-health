-- Favorite foods and meals. A favorite is a food, or a meal: a fixed copy of its items as they were when it was marked,
-- so editing or deleting the logged meal later changes nothing here.
create table public.favorites (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  -- A favorite food. Its favorite goes with it.
  food_id uuid references public.foods (id) on delete cascade,
  -- A favorite meal. Its items are in favorite_items.
  meal_type text check (meal_type in ('breakfast', 'lunch', 'dinner', 'snack')),
  -- What you call the meal; null shows its meal type.
  name text check (length(trim(name)) between 1 and 60),
  created_at timestamptz not null default now(),
  constraint favorites_food_or_meal check ((food_id is null) <> (meal_type is null)),
  constraint favorites_only_meals_have_names check (name is null or meal_type is not null),
  constraint favorites_food_once unique (user_id, food_id)
);

create index favorites_food_idx on public.favorites (food_id) where food_id is not null;

alter table public.favorites enable row level security;

-- Foreign keys ignore row-level security, so the food is looked up as the caller: someone else's private food is not there.
create policy "favorites_own" on public.favorites
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and (food_id is null or exists (select 1 from public.foods f where f.id = food_id))
  );

-- One item of a favorite meal: what save_meal writes to meal_items, with the same checks. An item keeps its numbers
-- when its food is deleted, as a logged one does.
create table public.favorite_items (
  id uuid primary key default gen_random_uuid(),
  favorite_id uuid not null references public.favorites (id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  food_id uuid references public.foods (id) on delete set null,
  -- Bounded and unique, so a favorite holds at most 100 items.
  position integer not null check (position between 0 and 99),
  name text not null check (length(trim(name)) >= 1),
  detail text,
  brand text,
  amount numeric(8, 2) not null check (amount > 0),
  basis_unit text not null check (basis_unit in ('g', 'ml')),
  portion_label text,
  kcal numeric(8, 2) not null check (kcal >= 0),
  protein_g numeric(7, 2) not null check (protein_g >= 0),
  carbs_g numeric(7, 2) not null check (carbs_g >= 0),
  fat_g numeric(7, 2) not null check (fat_g >= 0),
  numbers_from text not null check (numbers_from in ('database', 'label', 'estimate')),
  entered_as text not null default 'as_sold' check (entered_as in ('as_sold', 'cooked')),
  cooked_kind text
    check (cooked_kind in ('pasta', 'white_rice', 'brown_rice', 'grains', 'oats', 'beans_lentils', 'popcorn')),
  is_generic boolean not null default false,
  constraint favorite_items_cooked_needs_kind check (entered_as = 'as_sold' or cooked_kind is not null),
  constraint favorite_items_position_once unique (favorite_id, position)
);

create index favorite_items_food_idx on public.favorite_items (food_id) where food_id is not null;

alter table public.favorite_items enable row level security;

create policy "favorite_items_own" on public.favorite_items
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.favorites f
       where f.id = favorite_id and f.user_id = (select auth.uid()) and f.meal_type is not null
    )
    and (food_id is null or exists (select 1 from public.foods f where f.id = food_id))
  );

-- The copy is fixed: the name of a favorite is all that can be changed.
revoke update on public.favorites, public.favorite_items from anon, authenticated;
grant update (name) on public.favorites to authenticated;

-- At most 200 favorites each, which keeps the list one small read. The app shows this message.
create function public.favorites_limit()
returns trigger
language plpgsql volatile security invoker set search_path = ''
as $$
begin
  -- One at a time for each user, so two made at once cannot both be the last.
  perform pg_advisory_xact_lock(hashtextextended('favorites:' || new.user_id::text, 0));
  if (select count(*) from public.favorites where user_id = new.user_id) >= 200 then
    raise exception 'You can have up to 200 favorites. Remove one to add another.' using errcode = '22023';
  end if;
  return new;
end;
$$;

create trigger favorites_limit before insert on public.favorites
  for each row execute function public.favorites_limit();

-- Marks a meal: copies its items, in the shape save_meal takes, in one transaction. Runs as the caller, so row-level
-- security applies.
create function public.save_favorite_meal(p_meal_type text, p_items jsonb)
returns uuid
language plpgsql volatile security invoker set search_path = ''
as $$
declare
  favorite uuid;
begin
  if coalesce(jsonb_typeof(p_items), '') <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'A favorite meal needs at least one item' using errcode = '22023';
  end if;
  if jsonb_array_length(p_items) > 100 then
    raise exception 'A favorite meal can have up to 100 items' using errcode = '22023';
  end if;

  insert into public.favorites (meal_type) values (p_meal_type) returning id into favorite;

  insert into public.favorite_items (
    favorite_id, food_id, position, name, detail, brand, amount, basis_unit, portion_label,
    kcal, protein_g, carbs_g, fat_g, numbers_from, entered_as, cooked_kind, is_generic
  )
  select favorite, item.food_id, item.ord - 1, item.name, item.detail, item.brand, item.amount,
         item.basis_unit, item.portion_label, item.kcal, item.protein_g, item.carbs_g, item.fat_g,
         item.numbers_from, coalesce(item.entered_as, 'as_sold'), item.cooked_kind, coalesce(item.is_generic, false)
    from rows from (
      jsonb_to_recordset(p_items) as (
        food_id uuid, name text, detail text, brand text, amount numeric, basis_unit text,
        portion_label text, kcal numeric, protein_g numeric, carbs_g numeric, fat_g numeric,
        numbers_from text, entered_as text, cooked_kind text, is_generic boolean
      )
    ) with ordinality as item(
      food_id, name, detail, brand, amount, basis_unit, portion_label,
      kcal, protein_g, carbs_g, fat_g, numbers_from, entered_as, cooked_kind, is_generic, ord
    );

  return favorite;
end;
$$;

-- Your favorite foods, last marked first, with the columns of recent_foods: the portion sheet opens at the amount you
-- last logged, however long ago that was.
create function public.favorite_foods()
returns table (
  id uuid, name text, detail text, brand text, source text, basis_unit text,
  kcal_per_100 numeric, protein_g_per_100 numeric, carbs_g_per_100 numeric, fat_g_per_100 numeric,
  serving_label text, serving_amount numeric, label_photo_path text, cooked_kind text,
  is_mine boolean, times_logged bigint, last_logged_at timestamptz,
  last_amount numeric, last_portion_label text, last_entered_as text,
  favorited_at timestamptz
)
language sql stable security invoker set search_path = ''
as $$
  select f.id, f.name, f.detail, f.brand, f.source, f.basis_unit,
         f.kcal_per_100, f.protein_g_per_100, f.carbs_g_per_100, f.fat_g_per_100,
         f.serving_label, f.serving_amount, f.label_photo_path, f.cooked_kind,
         (f.owner_id is not null) as is_mine,
         u.times_logged,
         u.last_logged_at,
         li.amount as last_amount,
         li.portion_label as last_portion_label,
         li.entered_as as last_entered_as,
         fav.created_at as favorited_at
    from public.favorites fav
    join public.foods f on f.id = fav.food_id
   cross join lateral (
     select count(*) as times_logged, max(mi.created_at) as last_logged_at
       from public.meal_items mi
      where mi.user_id = fav.user_id and mi.food_id = f.id
   ) u
    left join lateral (
      select mi.amount, mi.portion_label, mi.entered_as
        from public.meal_items mi
       where mi.user_id = fav.user_id and mi.food_id = f.id
       order by mi.created_at desc, mi.position desc
       limit 1
    ) li on true
   where fav.user_id = (select auth.uid())
   order by fav.created_at desc, f.id;
$$;

revoke execute on function public.favorites_limit() from public, anon;
revoke execute on function public.save_favorite_meal(text, jsonb) from public, anon;
grant execute on function public.save_favorite_meal(text, jsonb) to authenticated;
revoke execute on function public.favorite_foods() from public, anon;
grant execute on function public.favorite_foods() to authenticated;
