-- Slice 4: barcodes and Cooked | Dry.

-- A food's "Cooks like" choice. Null means guess from the name (all shared foods start null);
-- 'none' means no Cooked | Dry switch. The ratio and cup weight come from the kind, in the app.
alter table public.foods
  add column cooked_kind text
    constraint foods_cooked_kind_check
    check (cooked_kind in ('none', 'pasta', 'white_rice', 'brown_rice', 'grains', 'oats', 'beans_lentils', 'popcorn')),
  -- Barcodes are stored normalized by the app and the barcode-lookup function: EAN-13 or EAN-8.
  add constraint foods_barcode_format check (barcode is null or barcode ~ '^([0-9]{8}|[0-9]{13})$');

-- How an item's amount was entered, and the kind that converted it. amount stays in the label's
-- own (as sold) unit either way, so totals never depend on the ratio after logging.
alter table public.meal_items
  add column entered_as text not null default 'as_sold'
    constraint meal_items_entered_as_check check (entered_as in ('as_sold', 'cooked')),
  add column cooked_kind text
    constraint meal_items_cooked_kind_check
    check (cooked_kind in ('pasta', 'white_rice', 'brown_rice', 'grains', 'oats', 'beans_lentils', 'popcorn')),
  add constraint meal_items_cooked_needs_kind check (entered_as = 'as_sold' or cooked_kind is not null);

-- save_meal also reads entered_as and cooked_kind (both optional in each item).
create or replace function public.save_meal(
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
    kcal, protein_g, carbs_g, fat_g, numbers_from, entered_as, cooked_kind
  )
  select meal, item.food_id, item.ord - 1, item.name, item.detail, item.brand, item.amount,
         item.basis_unit, item.portion_label, item.kcal, item.protein_g, item.carbs_g, item.fat_g,
         item.numbers_from, coalesce(item.entered_as, 'as_sold'), item.cooked_kind
    from rows from (
      jsonb_to_recordset(p_items) as (
        food_id uuid, name text, detail text, brand text, amount numeric, basis_unit text,
        portion_label text, kcal numeric, protein_g numeric, carbs_g numeric, fat_g numeric,
        numbers_from text, entered_as text, cooked_kind text
      )
    ) with ordinality as item(
      food_id, name, detail, brand, amount, basis_unit, portion_label,
      kcal, protein_g, carbs_g, fat_g, numbers_from, entered_as, cooked_kind, ord
    );

  return meal;
end;
$$;

-- search_foods and recent_foods also return cooked_kind (and recent_foods how the food was last
-- entered). Their return types change, so they are dropped and recreated. Bodies are otherwise
-- unchanged from 20261117094012 and 20261121224900.
drop function public.search_foods(text, integer);
drop function public.recent_foods(integer);

create function public.search_foods(query text, max_results integer default 25)
returns table (
  id uuid, name text, detail text, brand text, source text, basis_unit text,
  kcal_per_100 numeric, protein_g_per_100 numeric, carbs_g_per_100 numeric, fat_g_per_100 numeric,
  serving_label text, serving_amount numeric, label_photo_path text, cooked_kind text,
  is_mine boolean, times_logged bigint, last_logged_at timestamptz
)
language sql stable security invoker set search_path = ''
as $$
  with cleaned as (
    select regexp_replace(word, '[^[:alnum:]]', '', 'g') as token
      from unnest(string_to_array(lower(trim(query)), ' ')) as word
  ),
  input as (
    select
      lower(trim(query)) as raw,
      (select string_agg(token || ':*', ' & ') from cleaned where token <> '') as prefix_query,
      array(select token from cleaned where token <> '') as tokens
  ),
  usage as (
    select mi.food_id, count(*) as times_logged, max(mi.created_at) as last_logged_at
      from public.meal_items mi
     where mi.user_id = (select auth.uid()) and mi.food_id is not null
     group by mi.food_id
  )
  select f.id, f.name, f.detail, f.brand, f.source, f.basis_unit,
         f.kcal_per_100, f.protein_g_per_100, f.carbs_g_per_100, f.fat_g_per_100,
         f.serving_label, f.serving_amount, f.label_photo_path, f.cooked_kind,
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
            -- how much of the food's name the search covers: "whole milk" should find
            -- "Milk" (all of it) before "Potatoes, mashed, ... whole milk" (none of it)
            (select count(*) filter (where exists (select 1 from unnest(i.tokens) t where w like t || '%'))::numeric
                    / greatest(count(*), 1)
               from regexp_split_to_table(lower(f.name), '[^[:alnum:]]+') w
              where w <> '') desc,
            ts_rank(f.search_text, to_tsquery('english'::regconfig, i.prefix_query)) desc,
            length(f.name) + length(coalesce(f.detail, '')),
            f.name
   limit least(greatest(max_results, 1), 50);
$$;

create function public.recent_foods(max_results integer default 40)
returns table (
  id uuid, name text, detail text, brand text, source text, basis_unit text,
  kcal_per_100 numeric, protein_g_per_100 numeric, carbs_g_per_100 numeric, fat_g_per_100 numeric,
  serving_label text, serving_amount numeric, label_photo_path text, cooked_kind text,
  is_mine boolean, times_logged bigint, last_logged_at timestamptz,
  last_amount numeric, last_portion_label text, last_entered_as text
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
    select distinct on (mi.food_id) mi.food_id, mi.amount, mi.portion_label, mi.entered_as
      from public.meal_items mi
     where mi.user_id = (select auth.uid()) and mi.food_id is not null
     order by mi.food_id, mi.created_at desc, mi.position desc
  )
  select f.id, f.name, f.detail, f.brand, f.source, f.basis_unit,
         f.kcal_per_100, f.protein_g_per_100, f.carbs_g_per_100, f.fat_g_per_100,
         f.serving_label, f.serving_amount, f.label_photo_path, f.cooked_kind,
         (f.owner_id is not null) as is_mine,
         coalesce(u.times_logged, 0) as times_logged,
         u.last_logged_at,
         li.amount as last_amount,
         li.portion_label as last_portion_label,
         li.entered_as as last_entered_as
    from public.foods f
    left join usage u on u.food_id = f.id
    left join last_item li on li.food_id = f.id
   where f.owner_id = (select auth.uid()) or u.food_id is not null
   order by coalesce(u.last_logged_at, f.created_at) desc
   limit least(greatest(max_results, 1), 100);
$$;

revoke execute on function public.search_foods(text, integer) from public, anon;
grant execute on function public.search_foods(text, integer) to authenticated;
revoke execute on function public.recent_foods(integer) from public, anon;
grant execute on function public.recent_foods(integer) to authenticated;
