-- Milestone 1, slice 1: food database, search, and meal logging.
-- Draft: becomes a migration when slice 1 is built.

create extension if not exists pg_trgm with schema extensions;

-- A food. owner_id is null for shared reference foods (USDA, Open Food Facts)
-- and set for a user's own foods (label scans, manual entries).
create table public.foods (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid references auth.users (id) on delete cascade,
  source text not null check (source in
    ('usda_foundation', 'usda_sr_legacy', 'usda_survey', 'open_food_facts', 'label', 'manual')),
  source_ref text,
  name text not null check (length(trim(name)) >= 2),
  detail text,
  brand text,
  barcode text,
  basis_unit text not null default 'g' check (basis_unit in ('g', 'ml')),
  kcal_per_100 numeric(8, 2) not null check (kcal_per_100 >= 0),
  protein_g_per_100 numeric(7, 2) not null default 0 check (protein_g_per_100 >= 0),
  carbs_g_per_100 numeric(7, 2) not null default 0 check (carbs_g_per_100 >= 0),
  fat_g_per_100 numeric(7, 2) not null default 0 check (fat_g_per_100 >= 0),
  fiber_g_per_100 numeric(7, 2),
  sugar_g_per_100 numeric(7, 2),
  sat_fat_g_per_100 numeric(7, 2),
  sodium_mg_per_100 numeric(8, 2),
  serving_label text,
  serving_amount numeric(8, 2) check (serving_amount > 0),
  label_photo_path text,
  search_text tsvector generated always as (
    to_tsvector('english'::regconfig,
      coalesce(name, '') || ' ' || coalesce(detail, '') || ' ' || coalesce(brand, ''))
  ) stored,
  created_at timestamptz not null default now(),
  -- shared foods come from a source; personal foods are created by their owner
  check ((owner_id is null) = (source not in ('label', 'manual')))
);

create unique index foods_shared_source_ref_idx on public.foods (source, source_ref) where owner_id is null;
create index foods_search_idx on public.foods using gin (search_text);
create index foods_name_trgm_idx on public.foods using gin (lower(name) extensions.gin_trgm_ops);
create index foods_owner_idx on public.foods (owner_id) where owner_id is not null;
create index foods_barcode_idx on public.foods (barcode) where barcode is not null;

alter table public.foods enable row level security;

create policy "foods_select_shared_or_own" on public.foods
  for select to authenticated
  using (owner_id is null or owner_id = (select auth.uid()));

create policy "foods_insert_own" on public.foods
  for insert to authenticated
  with check (owner_id = (select auth.uid()));

create policy "foods_update_own" on public.foods
  for update to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

create policy "foods_delete_own" on public.foods
  for delete to authenticated
  using (owner_id = (select auth.uid()));

-- Named portions, e.g. "1 large" = 50 g.
create table public.food_portions (
  id bigint generated always as identity primary key,
  food_id uuid not null references public.foods (id) on delete cascade,
  label text not null check (length(trim(label)) >= 1),
  amount numeric(8, 2) not null check (amount > 0),
  position integer not null default 0
);

create index food_portions_food_idx on public.food_portions (food_id, position);

alter table public.food_portions enable row level security;

create policy "food_portions_select_visible_food" on public.food_portions
  for select to authenticated
  using (exists (select 1 from public.foods f where f.id = food_id));

create policy "food_portions_write_own_food" on public.food_portions
  for all to authenticated
  using (exists (select 1 from public.foods f where f.id = food_id and f.owner_id = (select auth.uid())))
  with check (exists (select 1 from public.foods f where f.id = food_id and f.owner_id = (select auth.uid())));

-- One meal.
create table public.meal_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  eaten_at timestamptz not null default now(),
  meal_type text not null check (meal_type in ('breakfast', 'lunch', 'dinner', 'snack')),
  note text,
  created_at timestamptz not null default now()
);

create index meal_logs_user_eaten_idx on public.meal_logs (user_id, eaten_at desc);

alter table public.meal_logs enable row level security;

create policy "meal_logs_own" on public.meal_logs
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- One item in a meal. Name and numbers are copied at logging time, so editing
-- a food later never rewrites what was logged in the past.
create table public.meal_items (
  id uuid primary key default gen_random_uuid(),
  meal_log_id uuid not null references public.meal_logs (id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  food_id uuid references public.foods (id) on delete set null,
  position integer not null default 0,
  name text not null,
  detail text,
  brand text,
  amount numeric(8, 2) not null check (amount > 0),
  basis_unit text not null check (basis_unit in ('g', 'ml')),
  portion_label text,
  kcal numeric(8, 2) not null check (kcal >= 0),
  protein_g numeric(7, 2) not null default 0,
  carbs_g numeric(7, 2) not null default 0,
  fat_g numeric(7, 2) not null default 0,
  fiber_g numeric(7, 2),
  sugar_g numeric(7, 2),
  sat_fat_g numeric(7, 2),
  sodium_mg numeric(8, 2),
  numbers_from text not null check (numbers_from in ('database', 'label', 'estimate')),
  is_generic boolean not null default false,
  created_at timestamptz not null default now()
);

create index meal_items_meal_idx on public.meal_items (meal_log_id, position);
create index meal_items_user_food_idx on public.meal_items (user_id, food_id) where food_id is not null;

alter table public.meal_items enable row level security;

create policy "meal_items_own" on public.meal_items
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- Search as you type. Your own foods come first, then foods you have logged
-- before, then the shared database. The last word matches as a prefix.
create function public.search_foods(query text, max_results integer default 25)
returns table (
  id uuid, name text, detail text, brand text, source text, basis_unit text,
  kcal_per_100 numeric, protein_g_per_100 numeric, carbs_g_per_100 numeric, fat_g_per_100 numeric,
  serving_label text, serving_amount numeric,
  is_mine boolean, times_logged bigint, last_logged_at timestamptz
)
language sql
stable
security invoker
set search_path = ''
as $$
  with input as (
    select
      lower(trim(query)) as raw,
      (select string_agg(token || ':*', ' & ')
         from (select regexp_replace(word, '[^[:alnum:]]', '', 'g') as token
                 from unnest(string_to_array(lower(trim(query)), ' ')) as word) as cleaned
        where token <> '') as prefix_query
  ),
  usage as (
    select mi.food_id, count(*) as times_logged, max(mi.created_at) as last_logged_at
      from public.meal_items mi
     where mi.user_id = (select auth.uid()) and mi.food_id is not null
     group by mi.food_id
  )
  select f.id, f.name, f.detail, f.brand, f.source, f.basis_unit,
         f.kcal_per_100, f.protein_g_per_100, f.carbs_g_per_100, f.fat_g_per_100,
         f.serving_label, f.serving_amount,
         (f.owner_id is not null) as is_mine,
         coalesce(u.times_logged, 0) as times_logged,
         u.last_logged_at
    from public.foods f
   cross join input i
    left join usage u on u.food_id = f.id
   where i.prefix_query is not null
     and (f.search_text @@ to_tsquery('english'::regconfig, i.prefix_query)
          -- typo fallback; strict_ avoids false matches such as "rice" in "licorice"
          or extensions.strict_word_similarity(i.raw, lower(f.name)) >= 0.45)
   order by (f.owner_id is not null) desc,
            (u.food_id is not null) desc,
            ts_rank(f.search_text, to_tsquery('english'::regconfig, i.prefix_query)) desc,
            length(f.name),
            f.name
   limit least(greatest(max_results, 1), 50);
$$;

-- Your own foods and foods you have logged, most recently used first.
create function public.my_foods(max_results integer default 25)
returns table (
  id uuid, name text, detail text, brand text, source text, basis_unit text,
  kcal_per_100 numeric, protein_g_per_100 numeric, carbs_g_per_100 numeric, fat_g_per_100 numeric,
  serving_label text, serving_amount numeric,
  is_mine boolean, times_logged bigint, last_logged_at timestamptz
)
language sql
stable
security invoker
set search_path = ''
as $$
  with usage as (
    select mi.food_id, count(*) as times_logged, max(mi.created_at) as last_logged_at
      from public.meal_items mi
     where mi.user_id = (select auth.uid()) and mi.food_id is not null
     group by mi.food_id
  )
  select f.id, f.name, f.detail, f.brand, f.source, f.basis_unit,
         f.kcal_per_100, f.protein_g_per_100, f.carbs_g_per_100, f.fat_g_per_100,
         f.serving_label, f.serving_amount,
         (f.owner_id is not null) as is_mine,
         coalesce(u.times_logged, 0) as times_logged,
         u.last_logged_at
    from public.foods f
    left join usage u on u.food_id = f.id
   where f.owner_id = (select auth.uid()) or u.food_id is not null
   order by coalesce(u.last_logged_at, f.created_at) desc
   limit least(greatest(max_results, 1), 100);
$$;
