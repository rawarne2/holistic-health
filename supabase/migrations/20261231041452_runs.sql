-- The run log: a run is typed in, or comes from Apple Health. The limits repeat RUN_LIMITS and RUN_KINDS in
-- packages/shared/src/runs.ts. A run's route is never stored, here or anywhere.
create table public.runs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  started_at timestamptz not null,
  distance_m numeric(9, 2) not null check (distance_m > 0 and distance_m <= 321869),
  -- running time, pauses left out when the source says so
  seconds integer not null check (seconds between 1 and 172800),
  kind text not null default 'easy' check (kind in ('easy', 'long', 'workout', 'race', 'other')),
  effort smallint check (effort between 1 and 10),
  -- asked how hard it was, and skipped
  effort_skipped boolean not null default false,
  avg_hr smallint check (avg_hr between 30 and 250),
  max_hr smallint check (max_hr between 30 and 250),
  climb_m numeric(7, 1) check (climb_m between 0 and 20000),
  indoor boolean,
  -- [{ "meters", "seconds" }], always read and saved with its run, so it needs no table
  splits jsonb not null default '[]'
    check (case when jsonb_typeof(splits) = 'array' then jsonb_array_length(splits) <= 400 else false end),
  split_unit text check (split_unit in ('mi', 'km')),
  note text check (length(note) <= 500),
  source text not null default 'typed' check (source in ('typed', 'health')),
  -- what a person typed or changed: an import leaves these alone
  edited text[] not null default '{}' check (
    edited <@ array[
      'started_at', 'distance_m', 'seconds', 'kind', 'effort', 'avg_hr', 'max_hr', 'climb_m', 'indoor', 'splits', 'note'
    ]
  ),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint runs_splits_have_a_unit check (split_unit is not null or splits = '[]')
);

create index runs_user_started_idx on public.runs (user_id, started_at desc);

alter table public.runs enable row level security;

create policy "runs_own" on public.runs
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- Which copy in Apple Health a run came from. A run can have several: the Watch's and Strava's.
create table public.run_sources (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  health_id text not null check (length(health_id) between 1 and 100),
  app text not null check (length(app) <= 100),
  -- Null once you delete the run. The row stays, so the run is not imported again.
  run_id uuid references public.runs (id) on delete set null,
  created_at timestamptz not null default now(),
  constraint run_sources_once unique (user_id, health_id)
);

create index run_sources_run_idx on public.run_sources (run_id);

alter table public.run_sources enable row level security;

create policy "run_sources_own" on public.run_sources
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and (
      run_id is null
      or exists (select 1 from public.runs r where r.id = run_id and r.user_id = (select auth.uid()))
    )
  );

-- Saves one copy from Apple Health: as a new run, or into `p_run_id`, with every value in `p_run`. A copy saved
-- before changes nothing. Returns its run, or null when you deleted that run.
create function public.save_health_run(p_health_id text, p_app text, p_run_id uuid, p_run jsonb)
returns uuid
language plpgsql volatile security invoker set search_path = ''
as $$
declare
  me constant uuid := (select auth.uid());
  known public.run_sources;
  given public.runs;
  saved uuid;
begin
  -- One at a time for each user, so two syncs cannot both find a copy new.
  perform pg_advisory_xact_lock(hashtextextended('runs:' || me::text, 0));
  select * into known from public.run_sources where user_id = me and health_id = p_health_id;
  if found then return known.run_id; end if;

  -- Only the columns named below are read from it.
  given := jsonb_populate_record(null::public.runs, p_run);
  if p_run_id is null then
    insert into public.runs (
      user_id, started_at, distance_m, seconds, kind, effort, avg_hr, max_hr, climb_m, indoor, splits, split_unit, note, source
    ) values (
      me, given.started_at, given.distance_m, given.seconds, given.kind, given.effort, given.avg_hr, given.max_hr,
      given.climb_m, given.indoor, given.splits, given.split_unit, given.note, 'health'
    ) returning id into saved;
  else
    update public.runs set
      started_at = given.started_at, distance_m = given.distance_m, seconds = given.seconds, kind = given.kind,
      effort = given.effort, avg_hr = given.avg_hr, max_hr = given.max_hr, climb_m = given.climb_m,
      indoor = given.indoor, splits = given.splits, split_unit = given.split_unit, note = given.note,
      updated_at = now()
    where id = p_run_id and user_id = me returning id into saved;
    if saved is null then raise exception 'That run is no longer there' using errcode = 'P0002'; end if;
  end if;
  insert into public.run_sources (user_id, health_id, app, run_id) values (me, p_health_id, p_app, saved);
  return saved;
end $$;

-- A copy was deleted in Apple Health. Its run goes too, unless another copy is left or you made it yours.
create function public.forget_health_run(p_health_id text)
returns void
language plpgsql volatile security invoker set search_path = ''
as $$
declare
  me constant uuid := (select auth.uid());
  its_run uuid;
begin
  perform pg_advisory_xact_lock(hashtextextended('runs:' || me::text, 0));
  delete from public.run_sources where user_id = me and health_id = p_health_id returning run_id into its_run;
  delete from public.runs r
   where r.id = its_run and r.user_id = me and r.source = 'health'
     and r.edited = '{}' and r.effort is null and r.note is null
     and not exists (select 1 from public.run_sources s where s.run_id = r.id);
end $$;

revoke execute on function public.save_health_run(text, text, uuid, jsonb) from public, anon;
grant execute on function public.save_health_run(text, text, uuid, jsonb) to authenticated;
revoke execute on function public.forget_health_run(text) from public, anon;
grant execute on function public.forget_health_run(text) to authenticated;
