-- Food search and My foods also return label_photo_path, so lists can show a label thumbnail.
-- The return type changes, so both functions are dropped and recreated.
drop function public.search_foods(text, integer);
drop function public.my_foods(integer);

create function public.search_foods(query text, max_results integer default 25)
returns table (
  id uuid, name text, detail text, brand text, source text, basis_unit text,
  kcal_per_100 numeric, protein_g_per_100 numeric, carbs_g_per_100 numeric, fat_g_per_100 numeric,
  serving_label text, serving_amount numeric, label_photo_path text,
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
         f.serving_label, f.serving_amount, f.label_photo_path,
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

create function public.my_foods(max_results integer default 25)
returns table (
  id uuid, name text, detail text, brand text, source text, basis_unit text,
  kcal_per_100 numeric, protein_g_per_100 numeric, carbs_g_per_100 numeric, fat_g_per_100 numeric,
  serving_label text, serving_amount numeric, label_photo_path text,
  is_mine boolean, times_logged bigint, last_logged_at timestamptz
)
language sql stable security invoker set search_path = ''
as $$
  with usage as (
    select mi.food_id, count(*) as times_logged, max(mi.created_at) as last_logged_at
      from public.meal_items mi
     where mi.user_id = (select auth.uid()) and mi.food_id is not null
     group by mi.food_id
  )
  select f.id, f.name, f.detail, f.brand, f.source, f.basis_unit,
         f.kcal_per_100, f.protein_g_per_100, f.carbs_g_per_100, f.fat_g_per_100,
         f.serving_label, f.serving_amount, f.label_photo_path,
         (f.owner_id is not null) as is_mine,
         coalesce(u.times_logged, 0) as times_logged,
         u.last_logged_at
    from public.foods f
    left join usage u on u.food_id = f.id
   where f.owner_id = (select auth.uid()) or u.food_id is not null
   order by coalesce(u.last_logged_at, f.created_at) desc
   limit least(greatest(max_results, 1), 100);
$$;
