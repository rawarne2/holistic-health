-- Slice 5: matching AI items to foods, storing captures, and the generic tag.

-- Scores foods for each AI item. `items` is a JSON array of {"search_terms": [...]}, most specific
-- term first. Returns up to `per_item` candidates per item (default 5, at most 10), best first.
-- Only shared foods and the caller's own foods are considered: row-level security, plus an explicit
-- owner check so it behaves the same when run as the table owner (the slice 5 measurement).
-- Score per food (best over its terms): 0.5 x share of the term's words in the food
--   + 0.3 x share of the food's name covered by the term + 0.2 x share of all the food's words covered
--   - 0.05 x term position; + 0.1 if it is yours, else + 0.05 if you have logged it.
create function public.match_foods(items jsonb, per_item integer default 5)
returns table (
  item_index integer, rank integer, score numeric,
  id uuid, name text, detail text, brand text, source text, basis_unit text,
  kcal_per_100 numeric, protein_g_per_100 numeric, carbs_g_per_100 numeric, fat_g_per_100 numeric,
  serving_label text, serving_amount numeric, label_photo_path text, cooked_kind text,
  is_mine boolean, times_logged bigint, last_logged_at timestamptz, portions jsonb
)
language sql stable security invoker set search_path = ''
as $$
  with item as (
    select (e.ord - 1)::integer as item_index, e.value as body
      from jsonb_array_elements(case when jsonb_typeof(items) = 'array' then items else '[]'::jsonb end)
           with ordinality as e(value, ord)
     where e.ord <= 20
  ),
  term as (
    select it.item_index, (t.ord - 1)::integer as term_index,
           array(select distinct lex
                   from unnest(tsvector_to_array(to_tsvector('english'::regconfig, t.value))) as lex) as lexemes
      from item it
     cross join lateral jsonb_array_elements_text(
             case when jsonb_typeof(it.body -> 'search_terms') = 'array' then it.body -> 'search_terms' else '[]'::jsonb end
           ) with ordinality as t(value, ord)
     where t.ord <= 4
  ),
  term_query as (
    -- quoted lexemes cast straight to tsquery, so nothing in a term is parsed as query syntax
    select te.item_index, te.term_index, te.lexemes,
           (select string_agg(quote_literal(lex), ' | ') from unnest(te.lexemes) as lex)::tsquery as tsq
      from term te
     where cardinality(te.lexemes) > 0
  ),
  usage as (
    select mi.food_id, count(*) as times_logged, max(mi.created_at) as last_logged_at
      from public.meal_items mi
     where mi.user_id = (select auth.uid()) and mi.food_id is not null
     group by mi.food_id
  ),
  hit as (
    select tq.item_index, tq.term_index, tq.lexemes, f.id, f.food_lex, f.name_lex
      from term_query tq
     cross join lateral (
       select f.id,
              tsvector_to_array(f.search_text) as food_lex,
              tsvector_to_array(to_tsvector('english'::regconfig, f.name)) as name_lex
         from public.foods f
        where f.search_text @@ tq.tsq
          and (f.owner_id is null or f.owner_id = (select auth.uid()))
        order by ts_rank(f.search_text, tq.tsq) desc
        limit 300
     ) f
  ),
  scored as (
    select h.item_index, h.id,
           max(
             0.5 * (select count(*) from unnest(h.lexemes) l where l = any (h.food_lex))::numeric / cardinality(h.lexemes)
             + 0.3 * coalesce((select count(*) from unnest(h.name_lex) w where w = any (h.lexemes))::numeric
                              / nullif(cardinality(h.name_lex), 0), 0)
             + 0.2 * coalesce((select count(*) from unnest(h.food_lex) w where w = any (h.lexemes))::numeric
                              / nullif(cardinality(h.food_lex), 0), 0)
             - 0.05 * h.term_index
           ) as text_score
      from hit h
     group by h.item_index, h.id
  ),
  boosted as (
    select s.item_index, s.id,
           round(s.text_score
                 + case when f.owner_id is not null then 0.1 when u.food_id is not null then 0.05 else 0 end, 4) as score,
           length(f.name) + length(coalesce(f.detail, '')) as name_length,
           f.name as sort_name
      from scored s
      join public.foods f on f.id = s.id
      left join usage u on u.food_id = s.id
  ),
  ranked as (
    select b.item_index, b.id, b.score,
           (row_number() over (partition by b.item_index order by b.score desc, b.name_length, b.sort_name, b.id))::integer as rank
      from boosted b
  )
  select r.item_index, r.rank, r.score,
         f.id, f.name, f.detail, f.brand, f.source, f.basis_unit,
         f.kcal_per_100, f.protein_g_per_100, f.carbs_g_per_100, f.fat_g_per_100,
         f.serving_label, f.serving_amount, f.label_photo_path, f.cooked_kind,
         (f.owner_id is not null) as is_mine,
         coalesce(u.times_logged, 0) as times_logged,
         u.last_logged_at,
         coalesce((select jsonb_agg(jsonb_build_object('label', p.label, 'amount', p.amount) order by p.position, p.id)
                     from public.food_portions p
                    where p.food_id = f.id), '[]'::jsonb) as portions
    from ranked r
    join public.foods f on f.id = r.id
    left join usage u on u.food_id = r.id
   where r.rank <= least(greatest(per_item, 1), 10)
   order by r.item_index, r.rank;
$$;

revoke execute on function public.match_foods(jsonb, integer) from public, anon;
grant execute on function public.match_foods(jsonb, integer) to authenticated;

-- One AI capture: what was sent, what the AI drafted with its matches, and what was logged.
create table public.captures (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  input_text text check (input_text is null or length(input_text) <= 2000),
  had_image boolean not null default false,
  model text not null check (length(model) between 1 and 100),
  draft jsonb not null,
  matches jsonb not null default '[]'::jsonb,
  saved jsonb,
  meal_log_id uuid references public.meal_logs (id) on delete set null,
  saved_at timestamptz,
  created_at timestamptz not null default now()
);

create index captures_user_created_idx on public.captures (user_id, created_at desc);
create index captures_meal_log_idx on public.captures (meal_log_id);

alter table public.captures enable row level security;

create policy "captures_own" on public.captures
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and (meal_log_id is null
         or exists (select 1 from public.meal_logs m where m.id = meal_log_id and m.user_id = (select auth.uid())))
  );

-- save_meal also reads is_generic (optional in each item, default false). Same signature, so grants stay.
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
    kcal, protein_g, carbs_g, fat_g, numbers_from, entered_as, cooked_kind, is_generic
  )
  select meal, item.food_id, item.ord - 1, item.name, item.detail, item.brand, item.amount,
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

  return meal;
end;
$$;
