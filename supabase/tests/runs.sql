-- Checks runs and run_sources: own rows only, every limit, one run for each copy from Apple Health, and what goes
-- when a run or a copy is deleted. Run after the runs migration. Everything is rolled back.
begin;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'rls-a@test.local'),
  ('00000000-0000-0000-0000-00000000000b', 'rls-b@test.local');
insert into public.runs (id, user_id, started_at, distance_m, seconds) values
  ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-00000000000b', '2026-12-30 18:04+00', 5000, 1500);
insert into public.run_sources (user_id, health_id, app, run_id) values
  ('00000000-0000-0000-0000-00000000000b', 'b-copy', 'Apple Watch', '00000000-0000-0000-0000-0000000000b1');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}', true);

-- Own rows only
do $$
declare
  user_a constant uuid := '00000000-0000-0000-0000-00000000000a';
  user_b constant uuid := '00000000-0000-0000-0000-00000000000b';
  run_b constant uuid := '00000000-0000-0000-0000-0000000000b1';
  mine uuid;
  n integer;
begin
  select (select count(*) from public.runs) + (select count(*) from public.run_sources) into n;
  if n <> 0 then raise exception 'RLS FAIL: user A sees % rows of others', n; end if;

  insert into public.runs (started_at, distance_m, seconds) values ('2026-12-30 18:04+00', 8207.65, 2540) returning id into mine;
  select count(*) into n from public.runs
   where id = mine and user_id = user_a and kind = 'easy' and source = 'typed' and splits = '[]' and edited = '{}'
     and not effort_skipped and distance_m = 8207.65;
  if n <> 1 then raise exception 'a typed run is not as expected'; end if;
  update public.runs set effort = 7 where id = mine;
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'user A could not change their run'; end if;

  update public.runs set effort = 1 where id = run_b;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'RLS FAIL: user A changed user B''s run'; end if;
  delete from public.runs where id = run_b;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'RLS FAIL: user A deleted user B''s run'; end if;
  delete from public.run_sources where user_id = user_b;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'RLS FAIL: user A deleted user B''s source'; end if;
  begin
    insert into public.runs (user_id, started_at, distance_m, seconds) values (user_b, now(), 1000, 300);
    raise exception 'RLS FAIL: user A wrote a run as user B';
  exception when insufficient_privilege then null;
  end;
  begin
    update public.runs set user_id = user_b where id = mine;
    raise exception 'RLS FAIL: user A gave a run to user B';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.run_sources (health_id, app, run_id) values ('x', 'Strava', run_b);
    raise exception 'RLS FAIL: a source points to user B''s run';
  exception when insufficient_privilege then null;
  end;
  insert into public.run_sources (health_id, app, run_id) values ('x', 'Strava', mine);
  begin
    update public.run_sources set run_id = run_b where health_id = 'x';
    raise exception 'RLS FAIL: a source was moved to user B''s run';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.save_health_run('y', 'Strava', run_b, to_jsonb(r)) from public.runs r where r.id = mine;
    raise exception 'RLS FAIL: a copy was saved into user B''s run';
  exception when no_data_found then null;
  end;
  -- B's own copy id is free for A to use.
  if public.save_health_run('b-copy', 'Apple Watch', null, '{"started_at":"2026-12-01T10:00:00Z","distance_m":5000,"seconds":1500,"kind":"easy","splits":[]}') is null then
    raise exception 'user B''s copy got in the way of user A''s';
  end if;
  delete from public.runs where user_id = user_a;
  delete from public.run_sources where user_id = user_a;
end $$;

-- Limits: `good` is accepted with each value just inside, and refused with each just outside
do $$
declare
  good constant jsonb := '{"started_at":"2026-12-30T18:04:00Z","distance_m":5000,"seconds":1500,"kind":"easy","splits":[],"source":"typed","edited":[],"effort_skipped":false}';
  change jsonb;
  too_many constant jsonb := (select jsonb_agg('{"meters":1000,"seconds":300}'::jsonb) from generate_series(1, 401));
  n integer;
begin
  for change in select * from jsonb_array_elements('[
    {}, {"distance_m":0.01}, {"distance_m":321869}, {"seconds":1}, {"seconds":172800}, {"effort":1}, {"effort":10},
    {"avg_hr":30,"max_hr":250}, {"climb_m":0}, {"climb_m":20000}, {"indoor":true}, {"kind":"long"}, {"kind":"workout"},
    {"kind":"race"}, {"kind":"other"}, {"splits":[{"meters":1000,"seconds":300}],"split_unit":"km"}, {"source":"health"},
    {"edited":["started_at","distance_m","seconds","kind","effort","avg_hr","max_hr","climb_m","indoor","splits","note"]}
  ]'::jsonb || jsonb_build_array(
    jsonb_build_object('note', repeat('a', 500)), jsonb_build_object('splits', too_many - 0, 'split_unit', 'mi')
  )) loop
    insert into public.runs
      select (jsonb_populate_record(null::public.runs, good || change || jsonb_build_object(
        'id', gen_random_uuid(), 'user_id', auth.uid(), 'created_at', now(), 'updated_at', now()))).*;
  end loop;

  for change in select * from jsonb_array_elements('[
    {"distance_m":0}, {"distance_m":-5}, {"distance_m":321869.01}, {"distance_m":null}, {"seconds":0}, {"seconds":172801},
    {"seconds":null}, {"started_at":null}, {"effort":0}, {"effort":11}, {"avg_hr":29}, {"max_hr":251}, {"climb_m":-0.1},
    {"climb_m":20000.1}, {"kind":"tempo"}, {"splits":[{"meters":1000,"seconds":300}]}, {"splits":{},"split_unit":"mi"},
    {"splits":"x","split_unit":"mi"}, {"splits":null}, {"split_unit":"m"}, {"source":"strava"}, {"edited":["pace"]},
    {"edited":["effort",null]}, {"edited":null}
  ]'::jsonb || jsonb_build_array(
    jsonb_build_object('note', repeat('a', 501)), jsonb_build_object('splits', too_many, 'split_unit', 'mi')
  )) loop
    begin
      insert into public.runs
        select (jsonb_populate_record(null::public.runs, good || change || jsonb_build_object(
          'id', gen_random_uuid(), 'user_id', auth.uid(), 'created_at', now(), 'updated_at', now()))).*;
    exception when check_violation or not_null_violation then continue;
    end;
    raise exception 'accepted a run with %', left(change::text, 80);
  end loop;
  select count(*) into n from public.runs;
  if n <> 20 then raise exception '% good runs were saved, not 20', n; end if;

  begin
    insert into public.run_sources (health_id, app) values ('', 'Strava');
    raise exception 'accepted an empty health_id';
  exception when check_violation then null;
  end;
  begin
    insert into public.run_sources (health_id, app) values (repeat('a', 101), 'Strava');
    raise exception 'accepted a long health_id';
  exception when check_violation then null;
  end;
  delete from public.runs where user_id = auth.uid();
end $$;

-- Copies from Apple Health
do $$
declare
  watch constant jsonb := '{"started_at":"2026-12-30T18:04:00Z","distance_m":8207.65,"seconds":2540,"kind":"easy","avg_hr":152,"splits":[{"meters":1609.34,"seconds":500}],"split_unit":"mi"}';
  one uuid;
  typed uuid;
  n integer;
begin
  one := public.save_health_run('watch-1', 'Apple Watch', null, watch);
  if public.save_health_run('watch-1', 'Apple Watch', null, watch || '{"seconds":1}') <> one then
    raise exception 'the same copy made another run';
  end if;
  select count(*) into n from public.runs where id = one and source = 'health' and seconds = 2540 and avg_hr = 152 and split_unit = 'mi';
  if n <> 1 or (select count(*) from public.runs) <> 1 then raise exception 'the imported run is not as expected'; end if;

  -- A second copy joins it, and cannot make itself someone else's or another run.
  if public.save_health_run('strava-1', 'Strava', one, watch || '{"max_hr":171,"id":"00000000-0000-0000-0000-0000000000b1","user_id":"00000000-0000-0000-0000-00000000000b","source":"typed"}') <> one then
    raise exception 'the second copy did not join the run';
  end if;
  select count(*) into n from public.runs where id = one and user_id = auth.uid() and source = 'health' and max_hr = 171;
  if n <> 1 then raise exception 'joining did not update the run, or changed what it must not'; end if;
  select count(*) into n from public.run_sources where run_id = one;
  if n <> 2 then raise exception '% sources, not 2', n; end if;

  -- One copy gone from Health: the other still holds the run.
  perform public.forget_health_run('strava-1');
  if not exists (select 1 from public.runs where id = one) then raise exception 'the run went with one of its two copies'; end if;

  -- Deleting the run keeps the copy's row, and it is not imported again.
  delete from public.runs where id = one;
  select count(*) into n from public.run_sources where health_id = 'watch-1' and run_id is null;
  if n <> 1 then raise exception 'the copy of a deleted run was not kept'; end if;
  if public.save_health_run('watch-1', 'Apple Watch', null, watch) is not null or exists (select 1 from public.runs) then
    raise exception 'a deleted run came back';
  end if;
  perform public.forget_health_run('watch-1');
  if exists (select 1 from public.run_sources) then raise exception 'a forgotten copy is still here'; end if;
  perform public.forget_health_run('never-seen');

  -- The last copy gone: an untouched run goes with it, one you made yours stays.
  one := public.save_health_run('w-plain', 'Apple Watch', null, watch);
  perform public.forget_health_run('w-plain');
  if exists (select 1 from public.runs where id = one) then raise exception 'an untouched run outlived its copy'; end if;

  one := public.save_health_run('w-effort', 'Apple Watch', null, watch);
  update public.runs set effort = 5 where id = one;
  one := public.save_health_run('w-note', 'Apple Watch', null, watch);
  update public.runs set note = 'Windy' where id = one;
  one := public.save_health_run('w-edited', 'Apple Watch', null, watch);
  update public.runs set edited = '{kind}' where id = one;
  insert into public.runs (started_at, distance_m, seconds) values ('2026-12-30 18:30+00', 8000, 2520) returning id into typed;
  perform public.save_health_run('w-typed', 'Apple Watch', typed, watch);
  perform public.forget_health_run(id) from unnest(array['w-effort', 'w-note', 'w-edited', 'w-typed']) id;
  select count(*) into n from public.runs;
  if n <> 4 then raise exception '% of 4 runs of your own were kept', n; end if;

  begin
    perform public.save_health_run('w-gone', 'Apple Watch', gen_random_uuid(), watch);
    raise exception 'saved into a run that is not there';
  exception when no_data_found then null;
  end;
  if exists (select 1 from public.run_sources where health_id = 'w-gone') then raise exception 'a failed save left its source'; end if;
end $$;

set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
do $$
declare n integer;
begin
  begin
    select (select count(*) from public.runs) + (select count(*) from public.run_sources) into n;
    if n <> 0 then raise exception 'RLS FAIL: anon sees % rows', n; end if;
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.save_health_run('z', 'Strava', null, '{}');
    raise exception 'anon may call save_health_run';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.forget_health_run('b-copy');
    raise exception 'anon may call forget_health_run';
  exception when insufficient_privilege then null;
  end;
end $$;

reset role;
do $$
declare
  user_b constant uuid := '00000000-0000-0000-0000-00000000000b';
  n integer;
begin
  select count(*) into n from public.runs r join public.run_sources s on s.run_id = r.id where r.user_id = user_b and r.seconds = 1500;
  if n <> 1 then raise exception 'user B''s run did not survive user A'; end if;
  -- Deleting the account deletes both.
  delete from auth.users where id = user_b;
  select (select count(*) from public.runs where user_id = user_b) + (select count(*) from public.run_sources where user_id = user_b) into n;
  if n <> 0 then raise exception 'runs outlived their account'; end if;
end $$;

rollback;

select 'runs: all checks passed' as result;
