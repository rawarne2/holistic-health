-- Milestone 2, slice 2: a repeating training week. Each edit saves a new version of the whole week from a
-- local day on, so past weeks keep what was planned (as daily_targets does). One-off moves and skips are
-- stored by date and leave the plan alone. The limits repeat PLAN_LIMITS in packages/shared/src/plan.ts.

-- One version of the week. A version without sessions means nothing is planned from that day.
create table public.training_plans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  -- the user's local day this version starts on
  effective_from date not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint training_plans_one_per_day unique (user_id, effective_from)
);

alter table public.training_plans enable row level security;

create policy "training_plans_own" on public.training_plans
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- One session of a weekday, up to two a day. Rest is a session too, alone in its day, so a rest day can be
-- told from a day with nothing set.
create table public.training_plan_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  plan_id uuid not null references public.training_plans (id) on delete cascade,
  -- 1 is Monday, 7 is Sunday
  weekday smallint not null check (weekday between 1 and 7),
  position smallint not null check (position in (0, 1)),
  -- stays the same from version to version while the session is edited, so a move or skip still finds it
  session_key text not null check (length(session_key) between 1 and 64),
  kind text not null check (kind in ('workout', 'run', 'activity', 'rest')),
  name text not null check (length(trim(name)) >= 1 and length(name) <= 100),
  distance numeric check (distance > 0 and distance <= 500),
  distance_unit text not null default 'mi' check (distance_unit in ('mi', 'km')),
  constraint training_plan_sessions_one_per_place unique (plan_id, weekday, position),
  constraint training_plan_sessions_one_per_key unique (plan_id, session_key),
  constraint training_plan_sessions_distance_for_runs check (distance is null or kind = 'run'),
  constraint training_plan_sessions_rest_first check (kind <> 'rest' or position = 0)
);

create index training_plan_sessions_user_idx on public.training_plan_sessions (user_id);

alter table public.training_plan_sessions enable row level security;

-- Foreign keys ignore row-level security, so the check also requires your own plan.
create policy "training_plan_sessions_own" on public.training_plan_sessions
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.training_plans p
       where p.id = plan_id and p.user_id = (select auth.uid())
    )
  );

-- One exercise of a workout session: a set count and an optional rep range. Weights are not planned.
create table public.training_plan_exercises (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  session_id uuid not null references public.training_plan_sessions (id) on delete cascade,
  position smallint not null check (position between 0 and 29),
  -- a plan is not a record of what was done, so it does not keep an exercise from being deleted
  exercise_id uuid not null references public.exercises (id) on delete cascade,
  sets smallint not null check (sets between 1 and 20),
  reps_min smallint,
  reps_max smallint,
  constraint training_plan_exercises_one_per_place unique (session_id, position),
  constraint training_plan_exercises_rep_range check (
    (reps_min is null and reps_max is null)
    or (reps_min is not null and reps_max is not null and reps_min >= 1 and reps_max <= 100 and reps_min <= reps_max)
  )
);

create index training_plan_exercises_user_idx on public.training_plan_exercises (user_id);
create index training_plan_exercises_exercise_idx on public.training_plan_exercises (exercise_id);

alter table public.training_plan_exercises enable row level security;

-- As for workout_sets: your own session, and an exercise you can see.
create policy "training_plan_exercises_own" on public.training_plan_exercises
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.training_plan_sessions s
       where s.id = session_id and s.user_id = (select auth.uid())
    )
    and exists (select 1 from public.exercises e where e.id = exercise_id)
  );

-- A change to one week only: the session planned for `date` moved to another day, or skipped (moved_to null).
-- session_key is not a foreign key: a version is rewritten when it is edited, and the change must survive that.
create table public.training_plan_changes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  date date not null,
  session_key text not null check (length(session_key) between 1 and 64),
  moved_to date,
  created_at timestamptz not null default now(),
  constraint training_plan_changes_one_per_session unique (user_id, date, session_key),
  -- before the session comes round again
  constraint training_plan_changes_within_the_week check (moved_to is null or moved_to - date between 1 and 6)
);

alter table public.training_plan_changes enable row level security;

create policy "training_plan_changes_own" on public.training_plan_changes
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- Saves a whole week from p_effective_from on, replacing that day's version and any later one (a later one comes
-- from saving further east, where it was already tomorrow). p_sessions is a JSON array, in order, of
-- {weekday, key, kind, name, distance, distance_unit, exercises: [{exercise_id, sets, reps_min, reps_max}]}.
-- Runs as the caller, so row-level security decides whose plan can be touched.
create function public.save_training_plan(p_effective_from date, p_sessions jsonb)
returns uuid
language plpgsql volatile security invoker set search_path = ''
as $$
declare
  plan uuid;
  item jsonb;
  session uuid;
begin
  if p_effective_from is null then
    raise exception 'A plan needs a start day' using errcode = '22023';
  end if;
  -- Past weeks keep what was planned. One day of slack for time zones behind UTC.
  if p_effective_from < (now() at time zone 'utc')::date - 1 then
    raise exception 'A plan cannot start in the past' using errcode = '22023';
  end if;
  if coalesce(jsonb_typeof(p_sessions), '') <> 'array' then
    raise exception 'A plan needs a list of sessions' using errcode = '22023';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_sessions) as e(value)
     group by e.value ->> 'weekday'
    having bool_or(e.value ->> 'kind' = 'rest') and count(*) > 1
  ) then
    raise exception 'A rest day has no other session' using errcode = '22023';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_sessions) as e(value)
     where coalesce(e.value ->> 'kind', '') <> 'workout'
       and jsonb_typeof(e.value -> 'exercises') = 'array'
       and jsonb_array_length(e.value -> 'exercises') > 0
  ) then
    raise exception 'Only a workout has exercises' using errcode = '22023';
  end if;

  insert into public.training_plans (effective_from)
  values (p_effective_from)
  on conflict (user_id, effective_from) do update set updated_at = now()
  returning id into plan;

  delete from public.training_plans where user_id = (select auth.uid()) and effective_from > p_effective_from;
  delete from public.training_plan_sessions where plan_id = plan;

  for item in
    select e.value || jsonb_build_object(
             'position', row_number() over (partition by e.value ->> 'weekday' order by e.ord) - 1)
      from jsonb_array_elements(p_sessions) with ordinality as e(value, ord)
     order by e.ord
  loop
    insert into public.training_plan_sessions
      (plan_id, weekday, position, session_key, kind, name, distance, distance_unit)
    values (
      plan, (item ->> 'weekday')::smallint, (item ->> 'position')::smallint, item ->> 'key', item ->> 'kind',
      trim(item ->> 'name'), (item ->> 'distance')::numeric, coalesce(item ->> 'distance_unit', 'mi')
    )
    returning id into session;

    if jsonb_typeof(item -> 'exercises') = 'array' then
      insert into public.training_plan_exercises (session_id, position, exercise_id, sets, reps_min, reps_max)
      select session, (x.ord - 1)::smallint, (x.value ->> 'exercise_id')::uuid, (x.value ->> 'sets')::smallint,
             (x.value ->> 'reps_min')::smallint, (x.value ->> 'reps_max')::smallint
        from jsonb_array_elements(item -> 'exercises') with ordinality as x(value, ord);
    end if;
  end loop;

  return plan;
end;
$$;

revoke execute on function public.save_training_plan(date, jsonb) from public, anon;
grant execute on function public.save_training_plan(date, jsonb) to authenticated;
