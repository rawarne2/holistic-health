-- Slice 6: the exercise library, workouts and their sets, saving a workout, exercise search,
-- recents and matching, last time's sets, sets per muscle, and captures linked to workouts.

-- The fixed muscle list: 16 groups, then the 44 detailed muscles, in the same order as
-- ALL_MUSCLE_IDS in packages/shared/src/muscles.ts (a unit test compares the two).
create function public.muscle_ids()
returns text[]
language plpgsql immutable security invoker set search_path = ''
as $$
declare
  muscle_ids constant text[] := array[
    'chest', 'shoulders', 'biceps', 'triceps', 'forearms', 'lats', 'upper_back', 'traps',
    'lower_back', 'abs', 'glutes', 'quads', 'hamstrings', 'calves', 'hips', 'neck',
    'upper_chest', 'mid_chest', 'lower_chest', 'serratus', 'front_delts', 'side_delts',
    'rear_delts', 'rotator_cuff', 'biceps_long_head', 'biceps_short_head', 'brachialis', 'triceps_long_head',
    'triceps_lateral_head', 'triceps_medial_head', 'wrist_flexors', 'wrist_extensors', 'brachioradialis', 'latissimus_dorsi',
    'teres_major', 'rhomboids', 'mid_traps', 'upper_traps', 'lower_traps', 'spinal_erectors',
    'upper_abs', 'lower_abs', 'obliques', 'transverse_abs', 'glute_max', 'glute_med',
    'glute_min', 'rectus_femoris', 'vastus_lateralis', 'vastus_medialis', 'biceps_femoris', 'semitendinosus_semimembranosus',
    'gastrocnemius', 'soleus', 'tibialis_anterior', 'adductors', 'abductors', 'hip_flexors',
    'neck_flexors', 'neck_extensors'
  ];
begin
  return muscle_ids;
end;
$$;

-- Muscles on the list, at most 4 secondary, none repeated (the main one included).
create function public.valid_muscles(main text, secondary text[])
returns boolean
language sql immutable security invoker set search_path = ''
as $$
  select (main is null or main = any (public.muscle_ids()))
     and secondary is not null
     and secondary <@ public.muscle_ids()
     and cardinality(secondary) <= 4
     and cardinality(secondary) = (select count(distinct m) from unnest(secondary) as m)
     and (main is null or not main = any (secondary));
$$;

-- An exercise. owner_id is null for the shared library (the exercise dataset)
-- and set for exercises a user created while logging.
create table public.exercises (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid references auth.users (id) on delete cascade,
  source text not null check (source in ('exercisedb', 'user')),
  source_ref text,
  name text not null check (length(trim(name)) between 1 and 200),
  kind text not null check (kind in ('weight_reps', 'bodyweight', 'hold', 'cardio')),
  body_part text,
  equipment text,
  main_muscle text,
  secondary_muscles text[] not null default '{}',
  muscles_from_ai boolean not null default false,
  instruction_steps text[] not null default '{}',
  search_text tsvector generated always as (
    to_tsvector('english'::regconfig, name || ' ' || coalesce(equipment, '') || ' ' || coalesce(body_part, ''))
  ) stored,
  created_at timestamptz not null default now(),
  check (public.valid_muscles(main_muscle, secondary_muscles)),
  -- only cardio may have no main muscle
  check (main_muscle is not null or kind = 'cardio'),
  -- library exercises come from the dataset; personal ones are created by their owner
  check ((owner_id is null) = (source = 'exercisedb'))
);

create unique index exercises_source_ref_idx on public.exercises (source, source_ref) where source_ref is not null;
create index exercises_search_idx on public.exercises using gin (search_text);
create index exercises_owner_idx on public.exercises (owner_id) where owner_id is not null;

alter table public.exercises enable row level security;

create policy "exercises_select_shared_or_own" on public.exercises
  for select to authenticated
  using (owner_id is null or owner_id = (select auth.uid()));

create policy "exercises_insert_own" on public.exercises
  for insert to authenticated
  with check (owner_id = (select auth.uid()) and source = 'user');

create policy "exercises_update_own" on public.exercises
  for update to authenticated
  using (owner_id = (select auth.uid()) and source = 'user')
  with check (owner_id = (select auth.uid()) and source = 'user');

create policy "exercises_delete_own" on public.exercises
  for delete to authenticated
  using (owner_id = (select auth.uid()) and source = 'user');

-- One finished workout. It belongs to the day it started.
create table public.workouts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  started_at timestamptz not null,
  ended_at timestamptz not null,
  name text check (length(name) <= 100),
  created_at timestamptz not null default now(),
  check (ended_at >= started_at)
);

create index workouts_user_started_idx on public.workouts (user_id, started_at desc);

alter table public.workouts enable row level security;

create policy "workouts_own" on public.workouts
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- One set. exercise_position orders the exercises in the workout, set_position the sets in each.
create table public.workout_sets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  workout_id uuid not null references public.workouts (id) on delete cascade,
  exercise_id uuid not null references public.exercises (id) on delete restrict,
  exercise_position integer not null check (exercise_position >= 0),
  set_position integer not null check (set_position >= 0),
  is_warmup boolean not null default false,
  reps integer check (reps >= 0),
  weight numeric check (weight >= 0),
  weight_unit text not null default 'lb' check (weight_unit in ('lb', 'kg')),
  seconds integer check (seconds >= 0),
  distance numeric check (distance >= 0),
  distance_unit text not null default 'mi' check (distance_unit in ('mi', 'km')),
  logged_at timestamptz not null default now()
);

create index workout_sets_workout_idx on public.workout_sets (workout_id);
create index workout_sets_user_exercise_idx on public.workout_sets (user_id, exercise_id);
create index workout_sets_exercise_idx on public.workout_sets (exercise_id);

alter table public.workout_sets enable row level security;

-- Foreign keys ignore row-level security, so the check also requires your own workout and an
-- exercise you can see. The subqueries run under the caller's row-level security.
create policy "workout_sets_own" on public.workout_sets
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.workouts w
       where w.id = workout_id and w.user_id = (select auth.uid())
    )
    and exists (select 1 from public.exercises e where e.id = exercise_id)
  );

-- Creates a workout (p_workout_id null) or rewrites an existing one: its times, its name, and all
-- of its sets. p_exercises is a JSON array of {exercise_id, new_exercise, sets}; exactly one of
-- exercise_id and new_exercise is set, and a new exercise is created as yours. Exercises without
-- sets are skipped. Runs as the caller, so row-level security decides whose workouts can be touched.
create function public.save_workout(
  p_workout_id uuid,
  p_started_at timestamptz,
  p_ended_at timestamptz,
  p_name text,
  p_exercises jsonb
)
returns uuid
language plpgsql volatile security invoker set search_path = ''
as $$
declare
  workout uuid;
  item jsonb;
  pending jsonb;
  exercise uuid;
  item_position integer := 0;
begin
  if coalesce(jsonb_typeof(p_exercises), '') <> 'array' then
    raise exception 'A workout needs at least one set' using errcode = '22023';
  end if;
  if not exists (
    select 1 from jsonb_array_elements(p_exercises) as e(value)
     where jsonb_typeof(e.value -> 'sets') = 'array' and jsonb_array_length(e.value -> 'sets') > 0
  ) then
    raise exception 'A workout needs at least one set' using errcode = '22023';
  end if;
  if p_started_at is null or p_ended_at is null then
    raise exception 'A workout needs a start and an end time' using errcode = '22023';
  end if;
  if p_started_at > now() + interval '1 minute' then
    raise exception 'Start time cannot be in the future' using errcode = '22023';
  end if;
  if p_ended_at < p_started_at then
    raise exception 'A workout cannot end before it starts' using errcode = '22023';
  end if;

  if p_workout_id is null then
    insert into public.workouts (started_at, ended_at, name)
    values (p_started_at, p_ended_at, nullif(trim(p_name), ''))
    returning id into workout;
  else
    update public.workouts
       set started_at = p_started_at, ended_at = p_ended_at, name = nullif(trim(p_name), '')
     where id = p_workout_id
    returning id into workout;
    if workout is null then
      raise exception 'Workout not found' using errcode = 'P0002';
    end if;
    delete from public.workout_sets where workout_id = workout;
  end if;

  for item in
    select e.value
      from jsonb_array_elements(p_exercises) with ordinality as e(value, ord)
     where jsonb_typeof(e.value -> 'sets') = 'array' and jsonb_array_length(e.value -> 'sets') > 0
     order by e.ord
  loop
    exercise := (item ->> 'exercise_id')::uuid;
    pending := item -> 'new_exercise';
    if exercise is null then
      if coalesce(jsonb_typeof(pending), '') <> 'object' then
        raise exception 'Each exercise needs an id or a new exercise' using errcode = '22023';
      end if;
      insert into public.exercises (owner_id, source, name, kind, main_muscle, secondary_muscles)
      values (
        auth.uid(), 'user', trim(pending ->> 'name'), pending ->> 'kind', pending ->> 'main_muscle',
        array(select jsonb_array_elements_text(
          case when jsonb_typeof(pending -> 'secondary_muscles') = 'array'
               then pending -> 'secondary_muscles' else '[]'::jsonb end))
      )
      returning id into exercise;
    elsif not exists (select 1 from public.exercises e where e.id = exercise) then
      raise exception 'Exercise not found' using errcode = 'P0002';
    end if;

    insert into public.workout_sets (
      workout_id, exercise_id, exercise_position, set_position, is_warmup,
      reps, weight, weight_unit, seconds, distance, distance_unit, logged_at
    )
    select workout, exercise, item_position, (s.ord - 1)::integer, coalesce(s.is_warmup, false),
           s.reps, s.weight, coalesce(s.weight_unit, 'lb'), s.seconds, s.distance,
           coalesce(s.distance_unit, 'mi'), coalesce(s.logged_at, now())
      from rows from (
        jsonb_to_recordset(item -> 'sets') as (
          reps integer, weight numeric, weight_unit text, seconds integer, distance numeric,
          distance_unit text, is_warmup boolean, logged_at timestamptz
        )
      ) with ordinality as s(reps, weight, weight_unit, seconds, distance, distance_unit, is_warmup, logged_at, ord);

    item_position := item_position + 1;
  end loop;

  return workout;
end;
$$;

-- Search as you type. Your own exercises come first, then exercises you have done before, then
-- the library. The last word matches as a prefix.
create function public.search_exercises(query text, max_results integer default 25)
returns table (
  id uuid, name text, source text, kind text, body_part text, equipment text,
  main_muscle text, secondary_muscles text[], muscles_from_ai boolean, instruction_steps text[],
  is_mine boolean, times_done bigint, last_done_at timestamptz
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
    select ws.exercise_id, count(distinct ws.workout_id) as times_done, max(w.started_at) as last_done_at
      from public.workout_sets ws
      join public.workouts w on w.id = ws.workout_id
     where ws.user_id = (select auth.uid())
     group by ws.exercise_id
  )
  select e.id, e.name, e.source, e.kind, e.body_part, e.equipment,
         e.main_muscle, e.secondary_muscles, e.muscles_from_ai, e.instruction_steps,
         (e.owner_id is not null) as is_mine,
         coalesce(u.times_done, 0) as times_done,
         u.last_done_at
    from public.exercises e
   cross join input i
    left join usage u on u.exercise_id = e.id
   where i.prefix_query is not null
     and (e.owner_id is null or e.owner_id = (select auth.uid()))
     and (e.search_text @@ to_tsquery('english'::regconfig, i.prefix_query)
          -- typo fallback; strict_ avoids matching a few letters inside a longer word
          or extensions.strict_word_similarity(i.raw, lower(e.name)) >= 0.45)
   order by (e.owner_id is not null) desc,
            (u.exercise_id is not null) desc,
            -- how much of the exercise's name the search covers
            (select count(*) filter (where exists (select 1 from unnest(i.tokens) t where w like t || '%'))::numeric
                    / greatest(count(*), 1)
               from regexp_split_to_table(lower(e.name), '[^[:alnum:]]+') w
              where w <> '') desc,
            ts_rank(e.search_text, to_tsquery('english'::regconfig, i.prefix_query)) desc,
            length(e.name),
            e.name
   limit least(greatest(max_results, 1), 50);
$$;

-- Your own exercises and exercises you have done, most recently done first.
create function public.recent_exercises(max_results integer default 30)
returns table (
  id uuid, name text, source text, kind text, body_part text, equipment text,
  main_muscle text, secondary_muscles text[], muscles_from_ai boolean, instruction_steps text[],
  is_mine boolean, times_done bigint, last_done_at timestamptz
)
language sql stable security invoker set search_path = ''
as $$
  with usage as (
    select ws.exercise_id, count(distinct ws.workout_id) as times_done, max(w.started_at) as last_done_at
      from public.workout_sets ws
      join public.workouts w on w.id = ws.workout_id
     where ws.user_id = (select auth.uid())
     group by ws.exercise_id
  )
  select e.id, e.name, e.source, e.kind, e.body_part, e.equipment,
         e.main_muscle, e.secondary_muscles, e.muscles_from_ai, e.instruction_steps,
         (e.owner_id is not null) as is_mine,
         coalesce(u.times_done, 0) as times_done,
         u.last_done_at
    from public.exercises e
    left join usage u on u.exercise_id = e.id
   where e.owner_id = (select auth.uid()) or u.exercise_id is not null
   order by coalesce(u.last_done_at, e.created_at) desc, e.name
   limit least(greatest(max_results, 1), 100);
$$;

-- Last time's sets for each exercise: the sets from your most recent workout with it (by start
-- time), other than exclude_workout. If it appears twice in that workout, its first block counts.
create function public.last_sets(exercise_ids uuid[], exclude_workout uuid default null)
returns table (
  exercise_id uuid, set_position integer, is_warmup boolean, reps integer, weight numeric,
  weight_unit text, seconds integer, distance numeric, distance_unit text, logged_at timestamptz
)
language sql stable security invoker set search_path = ''
as $$
  with latest as (
    select distinct on (ws.exercise_id) ws.exercise_id, ws.workout_id, ws.exercise_position
      from public.workout_sets ws
      join public.workouts w on w.id = ws.workout_id
     where ws.user_id = (select auth.uid())
       and ws.exercise_id = any (exercise_ids)
       and (exclude_workout is null or ws.workout_id <> exclude_workout)
     order by ws.exercise_id, w.started_at desc, w.id, ws.exercise_position
  )
  select ws.exercise_id, ws.set_position, ws.is_warmup, ws.reps, ws.weight,
         ws.weight_unit, ws.seconds, ws.distance, ws.distance_unit, ws.logged_at
    from latest l
    join public.workout_sets ws
      on ws.workout_id = l.workout_id
     and ws.exercise_id = l.exercise_id
     and ws.exercise_position = l.exercise_position
   order by ws.exercise_id, ws.set_position;
$$;

-- Scores library exercises for each AI exercise, the same way match_foods scores foods. `items`
-- is a JSON array of {"search_terms": [...], "equipment": "..." | null}, most specific term first.
-- Returns up to `per_item` candidates per item (default 10, at most 10), best first. Only library
-- exercises and the caller's own are considered: row-level security, plus an explicit owner check
-- so it behaves the same when run as the table owner.
-- Score per exercise (best over its terms): 0.5 x share of the term's words in the exercise
--   + 0.3 x share of the exercise's name covered by the term + 0.2 x share of all the exercise's
--   words covered - 0.05 x term position; + 0.1 if it is yours, else + 0.05 if you have done it;
--   + 0.1 if the item's equipment equals the exercise's (lower case, trimmed).
create function public.match_exercises(items jsonb, per_item integer default 10)
returns table (
  item_index integer, rank integer, score numeric,
  id uuid, name text, source text, kind text, body_part text, equipment text,
  main_muscle text, secondary_muscles text[], muscles_from_ai boolean, instruction_steps text[],
  is_mine boolean
)
language sql stable security invoker set search_path = ''
as $$
  with item as (
    select (e.ord - 1)::integer as item_index, e.value as body,
           nullif(lower(trim(e.value ->> 'equipment')), '') as equipment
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
    select distinct ws.exercise_id
      from public.workout_sets ws
     where ws.user_id = (select auth.uid())
  ),
  hit as (
    select tq.item_index, tq.term_index, tq.lexemes, x.id, x.exercise_lex, x.name_lex
      from term_query tq
     cross join lateral (
       select e.id,
              tsvector_to_array(e.search_text) as exercise_lex,
              tsvector_to_array(to_tsvector('english'::regconfig, e.name)) as name_lex
         from public.exercises e
        where e.search_text @@ tq.tsq
          and (e.owner_id is null or e.owner_id = (select auth.uid()))
        order by ts_rank(e.search_text, tq.tsq) desc
        limit 300
     ) x
  ),
  scored as (
    select h.item_index, h.id,
           max(
             0.5 * (select count(*) from unnest(h.lexemes) l where l = any (h.exercise_lex))::numeric / cardinality(h.lexemes)
             + 0.3 * coalesce((select count(*) from unnest(h.name_lex) w where w = any (h.lexemes))::numeric
                              / nullif(cardinality(h.name_lex), 0), 0)
             + 0.2 * coalesce((select count(*) from unnest(h.exercise_lex) w where w = any (h.lexemes))::numeric
                              / nullif(cardinality(h.exercise_lex), 0), 0)
             - 0.05 * h.term_index
           ) as text_score
      from hit h
     group by h.item_index, h.id
  ),
  boosted as (
    select s.item_index, s.id,
           round(s.text_score
                 + case when e.owner_id is not null then 0.1 when u.exercise_id is not null then 0.05 else 0 end
                 + case when it.equipment = lower(trim(e.equipment)) then 0.1 else 0 end, 4) as score,
           length(e.name) as name_length,
           e.name as sort_name
      from scored s
      join item it on it.item_index = s.item_index
      join public.exercises e on e.id = s.id
      left join usage u on u.exercise_id = s.id
  ),
  ranked as (
    select b.item_index, b.id, b.score,
           (row_number() over (partition by b.item_index order by b.score desc, b.name_length, b.sort_name, b.id))::integer as rank
      from boosted b
  )
  select r.item_index, r.rank, r.score,
         e.id, e.name, e.source, e.kind, e.body_part, e.equipment,
         e.main_muscle, e.secondary_muscles, e.muscles_from_ai, e.instruction_steps,
         (e.owner_id is not null) as is_mine
    from ranked r
    join public.exercises e on e.id = r.id
   where r.rank <= least(greatest(per_item, 1), 10)
   order by r.item_index, r.rank;
$$;

-- Every set of your workouts that started in [p_from, p_to), with its exercise's muscles, for
-- counting sets per muscle. A workout belongs to the day it started.
create function public.muscle_sets(p_from timestamptz, p_to timestamptz)
returns table (
  workout_id uuid, started_at timestamptz, is_warmup boolean, main_muscle text, secondary_muscles text[]
)
language sql stable security invoker set search_path = ''
as $$
  select w.id, w.started_at, ws.is_warmup, e.main_muscle, e.secondary_muscles
    from public.workouts w
    join public.workout_sets ws on ws.workout_id = w.id
    join public.exercises e on e.id = ws.exercise_id
   where w.user_id = (select auth.uid())
     and w.started_at >= p_from
     and w.started_at < p_to
   order by w.started_at, ws.exercise_position, ws.set_position;
$$;

-- A capture can now lead to a workout as well as a meal.
alter table public.captures
  add column workout_id uuid references public.workouts (id) on delete set null;

create index captures_workout_idx on public.captures (workout_id);

drop policy "captures_own" on public.captures;

create policy "captures_own" on public.captures
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and (meal_log_id is null
         or exists (select 1 from public.meal_logs m where m.id = meal_log_id and m.user_id = (select auth.uid())))
    and (workout_id is null
         or exists (select 1 from public.workouts w where w.id = workout_id and w.user_id = (select auth.uid())))
  );

revoke execute on function public.muscle_ids() from public, anon;
grant execute on function public.muscle_ids() to authenticated;
revoke execute on function public.valid_muscles(text, text[]) from public, anon;
grant execute on function public.valid_muscles(text, text[]) to authenticated;
revoke execute on function public.save_workout(uuid, timestamptz, timestamptz, text, jsonb) from public, anon;
grant execute on function public.save_workout(uuid, timestamptz, timestamptz, text, jsonb) to authenticated;
revoke execute on function public.search_exercises(text, integer) from public, anon;
grant execute on function public.search_exercises(text, integer) to authenticated;
revoke execute on function public.recent_exercises(integer) from public, anon;
grant execute on function public.recent_exercises(integer) to authenticated;
revoke execute on function public.last_sets(uuid[], uuid) from public, anon;
grant execute on function public.last_sets(uuid[], uuid) to authenticated;
revoke execute on function public.match_exercises(jsonb, integer) from public, anon;
grant execute on function public.match_exercises(jsonb, integer) to authenticated;
revoke execute on function public.muscle_sets(timestamptz, timestamptz) from public, anon;
grant execute on function public.muscle_sets(timestamptz, timestamptz) to authenticated;
