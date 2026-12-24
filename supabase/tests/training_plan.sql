-- Checks the training plan: each user sees and changes only their own rows, save_training_plan replaces a
-- day's version and nothing older, and the plan's limits hold.
-- Run after the training_plan migration. Everything is rolled back.
begin;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'rls-a@test.local'),
  ('00000000-0000-0000-0000-00000000000b', 'rls-b@test.local');

insert into public.exercises (id, owner_id, source, source_ref, name, kind, main_muscle) values
  ('40000000-0000-0000-0000-000000000001', null, 'exercisedb', 'test-zzqx-plan-bench', 'Zzqx bench press', 'weight_reps', 'chest'),
  ('40000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 'user', null, 'Zzqx own press', 'weight_reps', 'chest'),
  ('40000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000b', 'user', null, 'Zzqx secret press', 'weight_reps', 'chest');

-- User B's plan, written as the owner of the tables.
insert into public.training_plans (id, user_id, effective_from) values
  ('60000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000b', '2026-12-01');
insert into public.training_plan_sessions (id, user_id, plan_id, weekday, position, session_key, kind, name) values
  ('70000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000b', '60000000-0000-0000-0000-00000000000b', 1, 0, 'b1', 'workout', 'B day');
insert into public.training_plan_exercises (user_id, session_id, position, exercise_id, sets) values
  ('00000000-0000-0000-0000-00000000000b', '70000000-0000-0000-0000-00000000000b', 0, '40000000-0000-0000-0000-000000000001', 3);
insert into public.training_plan_changes (user_id, date, session_key) values
  ('00000000-0000-0000-0000-00000000000b', '2026-12-07', 'b1');

-- A version of A's from an earlier week, which nothing below may touch.
insert into public.training_plans (id, user_id, effective_from) values
  ('60000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', (now() at time zone 'utc')::date - 30);
insert into public.training_plan_sessions (user_id, plan_id, weekday, position, session_key, kind, name) values
  ('00000000-0000-0000-0000-00000000000a', '60000000-0000-0000-0000-00000000000a', 1, 0, 'old', 'workout', 'Old day');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}', true);

do $$
declare
  user_a constant uuid := '00000000-0000-0000-0000-00000000000a';
  user_b constant uuid := '00000000-0000-0000-0000-00000000000b';
  bench constant uuid := '40000000-0000-0000-0000-000000000001';
  b_plan constant uuid := '60000000-0000-0000-0000-00000000000b';
  b_session constant uuid := '70000000-0000-0000-0000-00000000000b';
  today constant date := (now() at time zone 'utc')::date;
  plan uuid;
  again uuid;
  s uuid;
  n integer;
  bad record;
begin
  -- A version saved further east, where it is already tomorrow: the save below replaces it.
  perform public.save_training_plan(today + 1, '[{"weekday":2,"key":"east","kind":"rest","name":"Rest day"}]');

  -- A whole week: a run and a lift on Monday (in the order given), rest on Sunday.
  plan := public.save_training_plan(today, '[
    {"weekday":7,"key":"s1","kind":"rest","name":"Rest day","distance":null,"distance_unit":"mi","exercises":[]},
    {"weekday":1,"key":"r1","kind":"run","name":" Easy run ","distance":5.5,"distance_unit":"km","exercises":[]},
    {"weekday":1,"key":"p1","kind":"workout","name":"Push day","distance":null,"distance_unit":"mi","exercises":[
      {"exercise_id":"40000000-0000-0000-0000-000000000001","sets":3,"reps_min":8,"reps_max":12},
      {"exercise_id":"40000000-0000-0000-0000-00000000000a","sets":2,"reps_min":null,"reps_max":null}]}
  ]');
  select count(*) into n from public.training_plans where effective_from >= today;
  if n <> 1 then raise exception 'expected the later version to be replaced, % versions from today on', n; end if;
  select count(*) into n from public.training_plan_sessions
   where plan_id = plan
     and ((weekday, position, session_key, name) = (1, 0, 'r1', 'Easy run') and distance = 5.5 and distance_unit = 'km'
       or (weekday, position, session_key, name) = (1, 1, 'p1', 'Push day') and distance is null
       or (weekday, position, session_key, name) = (7, 0, 's1', 'Rest day'));
  if n <> 3 then raise exception 'sessions not saved as given: % of 3 right', n; end if;
  select count(*) into n from public.training_plan_exercises e
    join public.training_plan_sessions t on t.id = e.session_id
   where t.plan_id = plan and t.session_key = 'p1'
     and ((e.position, e.exercise_id, e.sets) = (0, bench, 3) and e.reps_min = 8 and e.reps_max = 12
       or (e.position, e.sets) = (1, 2) and e.reps_min is null and e.reps_max is null);
  if n <> 2 then raise exception 'exercises not saved as given: % of 2 right', n; end if;

  -- Again the same day: the same version, with only the new sessions.
  again := public.save_training_plan(today, '[{"weekday":3,"key":"p1","kind":"activity","name":"Yoga"}]');
  if again <> plan then raise exception 'saving twice in a day made a second version'; end if;
  select count(*) into n from public.training_plan_sessions where plan_id = plan;
  if n <> 1 then raise exception 'expected 1 session after saving again, got %', n; end if;
  select count(*) into n from public.training_plan_sessions where session_key = 'old';
  if n <> 1 then raise exception 'an earlier version was changed'; end if;

  -- An empty week is a version. Yesterday (UTC) is allowed, for time zones behind.
  plan := public.save_training_plan(today, '[]');
  select count(*) into n from public.training_plan_sessions where plan_id = plan;
  if n <> 0 then raise exception 'expected an empty week, got % sessions', n; end if;
  perform public.save_training_plan(today - 1, '[]');

  -- Weeks the function or the tables must refuse. A failed save leaves the plan as it was.
  plan := public.save_training_plan(today, '[{"weekday":1,"key":"keep","kind":"activity","name":"Yoga"}]');
  for bad in
    select * from (values
      ('three sessions in a day', 0, '[{"weekday":1,"key":"a","kind":"run","name":"Run"},{"weekday":1,"key":"b","kind":"run","name":"Run"},{"weekday":1,"key":"c","kind":"run","name":"Run"}]'),
      ('rest beside a session',   0, '[{"weekday":1,"key":"a","kind":"rest","name":"Rest day"},{"weekday":1,"key":"b","kind":"run","name":"Run"}]'),
      ('one key twice',           0, '[{"weekday":1,"key":"a","kind":"run","name":"Run"},{"weekday":2,"key":"a","kind":"run","name":"Run"}]'),
      ('weekday 8',               0, '[{"weekday":8,"key":"a","kind":"run","name":"Run"}]'),
      ('no weekday',              0, '[{"key":"a","kind":"run","name":"Run"}]'),
      ('a blank name',            0, '[{"weekday":1,"key":"a","kind":"run","name":"  "}]'),
      ('an unknown kind',         0, '[{"weekday":1,"key":"a","kind":"swim","name":"Swim"}]'),
      ('distance on a workout',   0, '[{"weekday":1,"key":"a","kind":"workout","name":"Push","distance":5}]'),
      ('distance 0',              0, '[{"weekday":1,"key":"a","kind":"run","name":"Run","distance":0}]'),
      ('exercises on a run',      0, '[{"weekday":1,"key":"a","kind":"run","name":"Run","exercises":[{"exercise_id":"40000000-0000-0000-0000-000000000001","sets":3}]}]'),
      ('0 sets',                  0, '[{"weekday":1,"key":"a","kind":"workout","name":"Push","exercises":[{"exercise_id":"40000000-0000-0000-0000-000000000001","sets":0}]}]'),
      ('reps 12 to 8',            0, '[{"weekday":1,"key":"a","kind":"workout","name":"Push","exercises":[{"exercise_id":"40000000-0000-0000-0000-000000000001","sets":3,"reps_min":12,"reps_max":8}]}]'),
      ('one end of the reps',     0, '[{"weekday":1,"key":"a","kind":"workout","name":"Push","exercises":[{"exercise_id":"40000000-0000-0000-0000-000000000001","sets":3,"reps_min":8}]}]'),
      ('another user''s exercise', 0, '[{"weekday":1,"key":"a","kind":"workout","name":"Push","exercises":[{"exercise_id":"40000000-0000-0000-0000-00000000000b","sets":3}]}]'),
      ('21 sets',                 0, '[{"weekday":1,"key":"a","kind":"workout","name":"Push","exercises":[{"exercise_id":"40000000-0000-0000-0000-000000000001","sets":21}]}]'),
      ('101 reps',                0, '[{"weekday":1,"key":"a","kind":"workout","name":"Push","exercises":[{"exercise_id":"40000000-0000-0000-0000-000000000001","sets":3,"reps_min":8,"reps_max":101}]}]'),
      ('distance 501',            0, '[{"weekday":1,"key":"a","kind":"run","name":"Run","distance":501}]'),
      ('a 31st exercise',         0, (select jsonb_build_array(jsonb_build_object('weekday', 1, 'key', 'a', 'kind', 'workout', 'name', 'Push',
        'exercises', jsonb_agg(jsonb_build_object('exercise_id', '40000000-0000-0000-0000-000000000001', 'sets', 3))))::text from generate_series(1, 31))),
      ('a 101-character name',    0, jsonb_build_array(jsonb_build_object('weekday', 1, 'key', 'a', 'kind', 'run', 'name', repeat('x', 101)))::text),
      ('not a list',              0, '{"weekday":1}'),
      ('a start two days back',  -2, '[]')
    ) as t(label, days, sessions)
  loop
    begin
      perform public.save_training_plan(today + bad.days, bad.sessions::jsonb);
    exception
      when check_violation or unique_violation or not_null_violation or invalid_parameter_value or insufficient_privilege then
        continue;
    end;
    raise exception 'accepted: %', bad.label;
  end loop;
  select count(*) into n from public.training_plan_sessions where plan_id = plan and session_key = 'keep';
  if n <> 1 then raise exception 'a refused save changed the plan'; end if;

  -- One-off changes: 1 to 6 days on, or skipped; one per day and session.
  insert into public.training_plan_changes (date, session_key, moved_to) values (today, 'keep', today + 1);
  insert into public.training_plan_changes (date, session_key, moved_to) values (today, 'keep', today + 6)
  on conflict (user_id, date, session_key) do update set moved_to = excluded.moved_to;
  update public.training_plan_changes set moved_to = null where session_key = 'keep';
  foreach n in array array[-1, 0, 7] loop
    begin
      insert into public.training_plan_changes (date, session_key, moved_to) values (today, 'other', today + n);
      raise exception 'accepted a move of % days', n;
    exception when check_violation then null;
    end;
  end loop;

  -- Only your own rows are visible.
  select (select count(*) from public.training_plans where user_id <> user_a)
       + (select count(*) from public.training_plan_sessions where user_id <> user_a)
       + (select count(*) from public.training_plan_exercises where user_id <> user_a)
       + (select count(*) from public.training_plan_changes where user_id <> user_a) into n;
  if n <> 0 then raise exception 'RLS FAIL: user A sees % of user B''s plan rows', n; end if;

  -- Another user's rows cannot be changed or deleted.
  update public.training_plans set effective_from = '2026-11-01' where id = b_plan;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'RLS FAIL: user A changed user B''s plan'; end if;
  update public.training_plan_sessions set name = 'changed by A' where id = b_session;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'RLS FAIL: user A changed user B''s session'; end if;
  update public.training_plan_exercises set sets = 9 where user_id = user_b;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'RLS FAIL: user A changed user B''s exercise'; end if;
  update public.training_plan_changes set moved_to = '2026-12-08' where user_id = user_b;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'RLS FAIL: user A changed user B''s change'; end if;
  delete from public.training_plans where user_id = user_b;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'RLS FAIL: user A deleted user B''s plan'; end if;
  delete from public.training_plan_changes where user_id = user_b;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'RLS FAIL: user A deleted user B''s change'; end if;

  -- Nothing can be created for, or attached to, another user.
  begin
    insert into public.training_plans (user_id, effective_from) values (user_b, today);
    raise exception 'RLS FAIL: user A made a plan for user B';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.training_plan_sessions (plan_id, weekday, position, session_key, kind, name)
    values (b_plan, 2, 0, 'x', 'run', 'Run');
    raise exception 'RLS FAIL: user A added a session to user B''s plan';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.training_plan_exercises (session_id, position, exercise_id, sets) values (b_session, 1, bench, 3);
    raise exception 'RLS FAIL: user A added an exercise to user B''s session';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.training_plan_changes (user_id, date, session_key) values (user_b, today, 'x');
    raise exception 'RLS FAIL: user A made a change for user B';
  exception when insufficient_privilege then null;
  end;
  begin
    update public.training_plan_sessions set plan_id = b_plan where session_key = 'keep';
    raise exception 'RLS FAIL: user A moved a session into user B''s plan';
  exception when insufficient_privilege then null;
  end;

  -- Deleting your own exercise takes it out of the plan, and leaves the session.
  plan := public.save_training_plan(today, '[{"weekday":1,"key":"p1","kind":"workout","name":"Push","exercises":[{"exercise_id":"40000000-0000-0000-0000-00000000000a","sets":3}]}]');
  delete from public.exercises where id = '40000000-0000-0000-0000-00000000000a';
  select id into s from public.training_plan_sessions where plan_id = plan;
  if s is null then raise exception 'deleting an exercise deleted its session'; end if;
  select count(*) into n from public.training_plan_exercises where session_id = s;
  if n <> 0 then raise exception 'the deleted exercise is still planned'; end if;
end $$;

-- Someone who is not signed in sees nothing and cannot save.
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
do $$
declare n integer;
begin
  begin
    select (select count(*) from public.training_plans) + (select count(*) from public.training_plan_sessions)
         + (select count(*) from public.training_plan_exercises) + (select count(*) from public.training_plan_changes) into n;
    if n <> 0 then raise exception 'RLS FAIL: anon sees % plan rows', n; end if;
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.save_training_plan(current_date, '[]');
    raise exception 'RLS FAIL: anon called save_training_plan';
  exception when insufficient_privilege then null;
  end;
end $$;

reset role;
do $$
declare n integer;
begin
  select count(*) into n from public.training_plan_exercises e
    join public.training_plan_sessions s on s.id = e.session_id
   where s.plan_id = '60000000-0000-0000-0000-00000000000b' and s.name = 'B day' and e.sets = 3;
  if n <> 1 then raise exception 'user B''s plan did not survive user A'; end if;
end $$;

rollback;

select 'training_plan: all checks passed' as result;
