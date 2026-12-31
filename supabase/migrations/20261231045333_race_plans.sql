-- Dated plans: every date can differ, up to a race. While one runs it answers for its days in place of the weekly
-- plan, which is not touched. Moves and skips are in training_plan_changes, as the weekly plan's are.
-- The limits repeat RACE_PLAN_LIMITS in packages/shared/src/race-plan.ts and PLAN_LIMITS in plan.ts.
create table public.race_plans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (length(trim(name)) >= 1 and length(name) <= 100),
  -- both null for a plan without a race
  race_date date,
  race_m numeric(9, 2) check (race_m > 0 and race_m <= 321869),
  -- the first and last day, both the user's local days, both included
  starts_on date not null,
  ends_on date not null,
  -- the first day it no longer applies, when it was ended early
  ended_on date,
  origin text not null default 'manual' check (origin in ('manual', 'pasted', 'built')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint race_plans_one_to_thirty_weeks check (ends_on - starts_on between 6 and 209),
  constraint race_plans_race_on_a_day check (race_date between starts_on and ends_on),
  constraint race_plans_race_has_both check ((race_date is null) = (race_m is null)),
  constraint race_plans_ended_within check (ended_on > starts_on and ended_on <= ends_on)
);

create index race_plans_user_idx on public.race_plans (user_id, starts_on);

alter table public.race_plans enable row level security;

create policy "race_plans_own" on public.race_plans
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- One session of one date, up to two a day.
create table public.race_plan_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  plan_id uuid not null references public.race_plans (id) on delete cascade,
  date date not null,
  position smallint not null check (position in (0, 1)),
  -- a move or a skip finds its session by the date and this
  session_key text not null check (length(session_key) between 1 and 64),
  kind text not null check (kind in ('workout', 'run', 'activity', 'rest')),
  name text not null check (length(trim(name)) >= 1 and length(name) <= 100),
  distance numeric check (distance > 0 and distance <= 500),
  distance_unit text not null default 'mi' check (distance_unit in ('mi', 'km')),
  run_kind text check (run_kind in ('easy', 'long', 'workout', 'race', 'other')),
  -- a run planned by time
  minutes smallint check (minutes between 1 and 600),
  effort_low smallint check (effort_low between 1 and 10),
  effort_high smallint check (effort_high between 1 and 10),
  steps text check (length(steps) <= 300),
  reason text check (length(reason) <= 300),
  note text check (length(note) <= 300),
  -- a local time, "06:30"
  start_time text check (start_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  lighter boolean not null default false,
  constraint race_plan_sessions_one_per_place unique (plan_id, date, position),
  constraint race_plan_sessions_one_per_key unique (user_id, date, session_key),
  constraint race_plan_sessions_for_runs check (kind = 'run' or (distance is null and run_kind is null and minutes is null)),
  constraint race_plan_sessions_effort_range check ((effort_low is null) = (effort_high is null) and effort_low <= effort_high),
  constraint race_plan_sessions_rest_first check (kind <> 'rest' or position = 0)
);

alter table public.race_plan_sessions enable row level security;

-- Foreign keys ignore row-level security, so the check also requires your own plan.
create policy "race_plan_sessions_own" on public.race_plan_sessions
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.race_plans p where p.id = plan_id and p.user_id = (select auth.uid()))
  );

-- One exercise of a workout session, as in training_plan_exercises.
create table public.race_plan_exercises (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  session_id uuid not null references public.race_plan_sessions (id) on delete cascade,
  position smallint not null check (position between 0 and 29),
  exercise_id uuid not null references public.exercises (id) on delete cascade,
  sets smallint not null check (sets between 1 and 20),
  reps_min smallint,
  reps_max smallint,
  constraint race_plan_exercises_one_per_place unique (session_id, position),
  constraint race_plan_exercises_rep_range check (
    (reps_min is null and reps_max is null)
    or (reps_min is not null and reps_max is not null and reps_min >= 1 and reps_max <= 100 and reps_min <= reps_max)
  )
);

create index race_plan_exercises_user_idx on public.race_plan_exercises (user_id);
create index race_plan_exercises_exercise_idx on public.race_plan_exercises (exercise_id);

alter table public.race_plan_exercises enable row level security;

create policy "race_plan_exercises_own" on public.race_plan_exercises
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.race_plan_sessions s where s.id = session_id and s.user_id = (select auth.uid()))
    and exists (select 1 from public.exercises e where e.id = exercise_id)
  );

-- Adds sessions to a plan: a JSON array, in order within each date, of {date, key, kind, name, distance,
-- distance_unit, run_kind, minutes, effort_low, effort_high, steps, reason, note, start_time, lighter, exercises}.
-- For the functions below; row-level security decides whose plan can be touched.
create function public.add_race_plan_sessions(p_plan_id uuid, p_sessions jsonb)
returns void
language plpgsql volatile security invoker set search_path = ''
as $$
declare
  plan public.race_plans;
  item jsonb;
  session uuid;
begin
  select * into plan from public.race_plans where id = p_plan_id and user_id = (select auth.uid());
  if not found then raise exception 'That plan is no longer there' using errcode = 'P0002'; end if;
  if coalesce(jsonb_typeof(p_sessions), '') <> 'array' then
    raise exception 'A plan needs a list of sessions' using errcode = '22023';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_sessions) as e(value)
     where (e.value ->> 'date') is null or (e.value ->> 'date')::date not between plan.starts_on and plan.ends_on
  ) then
    raise exception 'A session is outside the plan' using errcode = '22023';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_sessions) as e(value)
     group by e.value ->> 'date'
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

  for item in
    select e.value || jsonb_build_object('position', row_number() over (partition by e.value ->> 'date' order by e.ord) - 1)
      from jsonb_array_elements(p_sessions) with ordinality as e(value, ord)
     order by e.ord
  loop
    insert into public.race_plan_sessions (
      plan_id, date, position, session_key, kind, name, distance, distance_unit, run_kind, minutes,
      effort_low, effort_high, steps, reason, note, start_time, lighter
    ) values (
      p_plan_id, (item ->> 'date')::date, (item ->> 'position')::smallint, item ->> 'key', item ->> 'kind',
      trim(item ->> 'name'), (item ->> 'distance')::numeric, coalesce(item ->> 'distance_unit', 'mi'),
      item ->> 'run_kind', (item ->> 'minutes')::smallint, (item ->> 'effort_low')::smallint,
      (item ->> 'effort_high')::smallint, item ->> 'steps', item ->> 'reason', item ->> 'note',
      item ->> 'start_time', coalesce((item ->> 'lighter')::boolean, false)
    )
    returning id into session;

    if jsonb_typeof(item -> 'exercises') = 'array' then
      insert into public.race_plan_exercises (session_id, position, exercise_id, sets, reps_min, reps_max)
      select session, (x.ord - 1)::smallint, (x.value ->> 'exercise_id')::uuid, (x.value ->> 'sets')::smallint,
             (x.value ->> 'reps_min')::smallint, (x.value ->> 'reps_max')::smallint
        from jsonb_array_elements(item -> 'exercises') with ordinality as x(value, ord);
    end if;
  end loop;
end $$;

-- Starts a plan with all its days. `p_plan` is {name, race_date, race_m, starts_on, ends_on, origin}. Refused while
-- another plan still applies on or after its first day.
create function public.start_race_plan(p_plan jsonb, p_sessions jsonb)
returns uuid
language plpgsql volatile security invoker set search_path = ''
as $$
declare
  me constant uuid := (select auth.uid());
  first_day constant date := (p_plan ->> 'starts_on')::date;
  plan uuid;
begin
  -- One at a time for each user, so a double tap cannot start two.
  perform pg_advisory_xact_lock(hashtextextended('race_plans:' || me::text, 0));
  -- One day of slack for time zones behind UTC.
  if first_day is null or first_day < (now() at time zone 'utc')::date - 1 then
    raise exception 'A plan cannot start in the past' using errcode = '22023';
  end if;
  if exists (
    select 1 from public.race_plans p where p.user_id = me and coalesce(p.ended_on, p.ends_on + 1) > first_day
  ) then
    raise exception 'End your current plan first' using errcode = '22023';
  end if;
  insert into public.race_plans (name, race_date, race_m, starts_on, ends_on, origin)
  values (
    trim(p_plan ->> 'name'), (p_plan ->> 'race_date')::date, (p_plan ->> 'race_m')::numeric, first_day,
    (p_plan ->> 'ends_on')::date, coalesce(p_plan ->> 'origin', 'manual')
  )
  returning id into plan;
  perform public.add_race_plan_sessions(plan, p_sessions);
  return plan;
end $$;

-- Replaces one day of a plan that still applies on it. A past day stays as it was.
create function public.save_race_plan_day(p_plan_id uuid, p_date date, p_sessions jsonb)
returns void
language plpgsql volatile security invoker set search_path = ''
as $$
declare
  me constant uuid := (select auth.uid());
  before text[];
begin
  perform pg_advisory_xact_lock(hashtextextended('race_plans:' || me::text, 0));
  if p_date is null or p_date < (now() at time zone 'utc')::date - 1 then
    raise exception 'A past day cannot be changed' using errcode = '22023';
  end if;
  if not exists (
    select 1 from public.race_plans p
     where p.id = p_plan_id and p.user_id = me and p_date >= p.starts_on and p_date < coalesce(p.ended_on, p.ends_on + 1)
  ) then
    raise exception 'The plan no longer has that day' using errcode = 'P0002';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_sessions) as e(value) where (e.value ->> 'date')::date is distinct from p_date
  ) then
    raise exception 'A session is for another day' using errcode = '22023';
  end if;
  select coalesce(array_agg(s.session_key), '{}') into before
    from public.race_plan_sessions s where s.plan_id = p_plan_id and s.date = p_date;
  delete from public.race_plan_sessions where plan_id = p_plan_id and date = p_date;
  perform public.add_race_plan_sessions(p_plan_id, p_sessions);
  -- A move or a skip of a session that is gone means nothing any more.
  delete from public.training_plan_changes c
   where c.user_id = me and c.date = p_date and c.session_key = any (before)
     and not exists (
       select 1 from public.race_plan_sessions s
        where s.plan_id = p_plan_id and s.date = p_date and s.session_key = c.session_key
     );
  update public.race_plans set updated_at = now() where id = p_plan_id;
end $$;

-- Ends a plan: from `p_on` the weekly plan applies again, and earlier days keep what was planned. A plan that would
-- not have had a day is deleted. Ending it again never makes it longer.
create function public.end_race_plan(p_plan_id uuid, p_on date)
returns void
language plpgsql volatile security invoker set search_path = ''
as $$
declare
  me constant uuid := (select auth.uid());
begin
  perform pg_advisory_xact_lock(hashtextextended('race_plans:' || me::text, 0));
  if p_on is null or p_on < (now() at time zone 'utc')::date - 1 then
    raise exception 'A plan cannot be ended in the past' using errcode = '22023';
  end if;
  delete from public.race_plans where id = p_plan_id and user_id = me and starts_on >= p_on;
  update public.race_plans set ended_on = p_on, updated_at = now()
   where id = p_plan_id and user_id = me and p_on <= ends_on and (ended_on is null or ended_on > p_on);
end $$;

revoke execute on function public.add_race_plan_sessions(uuid, jsonb) from public, anon;
grant execute on function public.add_race_plan_sessions(uuid, jsonb) to authenticated;
revoke execute on function public.start_race_plan(jsonb, jsonb) from public, anon;
grant execute on function public.start_race_plan(jsonb, jsonb) to authenticated;
revoke execute on function public.save_race_plan_day(uuid, date, jsonb) from public, anon;
grant execute on function public.save_race_plan_day(uuid, date, jsonb) to authenticated;
revoke execute on function public.end_race_plan(uuid, date) from public, anon;
grant execute on function public.end_race_plan(uuid, date) to authenticated;
