-- Checks dated plans: own rows only, one plan at a time, a day replaced without touching the others, past days left
-- alone, ending, and every limit. Run after the race_plans migration. Everything is rolled back.
begin;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'rls-a@test.local'),
  ('00000000-0000-0000-0000-00000000000b', 'rls-b@test.local');
insert into public.exercises (id, owner_id, source, source_ref, name, kind, main_muscle) values
  ('40000000-0000-0000-0000-000000000001', null, 'exercisedb', 'test-zzqx-race-squat', 'Zzqx squat', 'weight_reps', 'quads'),
  ('40000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000b', 'user', null, 'Zzqx secret squat', 'weight_reps', 'quads');
-- User B's plan, written as the owner of the tables.
insert into public.race_plans (id, user_id, name, starts_on, ends_on) values
  ('60000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000b', 'B race', current_date, current_date + 20);
insert into public.race_plan_sessions (id, user_id, plan_id, date, position, session_key, kind, name) values
  ('70000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000b', '60000000-0000-0000-0000-00000000000b', current_date, 0, 'b1', 'run', 'B run');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}', true);

do $$
declare
  user_b constant uuid := '00000000-0000-0000-0000-00000000000b';
  b_plan constant uuid := '60000000-0000-0000-0000-00000000000b';
  b_session constant uuid := '70000000-0000-0000-0000-00000000000b';
  today constant date := (now() at time zone 'utc')::date;
  plan_of constant jsonb := jsonb_build_object('name', ' My race ', 'race_date', today + 20, 'race_m', 42195, 'starts_on', today, 'ends_on', today + 20);
  days constant jsonb := jsonb_build_array(
    jsonb_build_object('date', today, 'key', 'k1', 'kind', 'run', 'name', 'Threshold run', 'distance', 5, 'distance_unit', 'mi', 'run_kind', 'workout',
      'effort_low', 7, 'effort_high', 8, 'steps', '1 mi easy, then hard', 'reason', 'First hard run', 'note', 'Foot block', 'start_time', '06:30'),
    jsonb_build_object('date', today, 'key', 'k2', 'kind', 'workout', 'name', 'Legs', 'lighter', true, 'exercises',
      '[{"exercise_id":"40000000-0000-0000-0000-000000000001","sets":3,"reps_min":5,"reps_max":8}]'::jsonb),
    jsonb_build_object('date', today + 1, 'key', 'k3', 'kind', 'rest', 'name', 'Rest'),
    jsonb_build_object('date', today + 20, 'key', 'k4', 'kind', 'run', 'name', 'My race', 'distance', 26.22, 'run_kind', 'race'));
  one constant jsonb := jsonb_build_object('date', today + 2, 'key', 'x', 'kind', 'run', 'name', 'Run');
  plan uuid;
  n integer;
  bad record;
begin
  select (select count(*) from public.race_plans) + (select count(*) from public.race_plan_sessions) into n;
  if n <> 0 then raise exception 'RLS FAIL: user A sees % rows of others', n; end if;

  plan := public.start_race_plan(plan_of, days);
  select count(*) into n from public.race_plans where id = plan and name = 'My race' and origin = 'manual' and ended_on is null;
  if n <> 1 then raise exception 'the plan is not as expected'; end if;
  select count(*) into n from public.race_plan_sessions where plan_id = plan and
    ((session_key = 'k1' and position = 0 and effort_high = 8 and start_time = '06:30' and not lighter) or (session_key = 'k2' and position = 1 and lighter)
      or (session_key in ('k3', 'k4') and position = 0));
  if n <> 4 then raise exception '% of 4 sessions are as expected', n; end if;
  select count(*) into n from public.race_plan_exercises e join public.race_plan_sessions s on s.id = e.session_id where s.session_key = 'k2' and e.sets = 3;
  if n <> 1 then raise exception 'the exercise is not there'; end if;

  -- One at a time, also when the other would come later.
  begin
    perform public.start_race_plan(plan_of || jsonb_build_object('starts_on', today + 10, 'ends_on', today + 30, 'race_date', today + 30), '[]');
    raise exception 'started a second plan';
  exception when invalid_parameter_value then null;
  end;

  -- A day is replaced, the others stay, and a skip goes with its session only.
  insert into public.training_plan_changes (date, session_key, moved_to) values (today, 'k1', today + 3), (today, 'k2', null), (today, 'weekly', null);
  perform public.save_race_plan_day(plan, today, jsonb_build_array(days -> 1));
  select count(*) into n from public.race_plan_sessions where plan_id = plan;
  if n <> 3 then raise exception '% sessions after replacing a day, not 3', n; end if;
  select count(*) into n from public.training_plan_changes where session_key in ('k2', 'weekly');
  if n <> 2 or exists (select 1 from public.training_plan_changes where session_key = 'k1') then raise exception 'the wrong changes went'; end if;
  perform public.save_race_plan_day(plan, today + 1, '[]');
  if exists (select 1 from public.race_plan_sessions where date = today + 1) then raise exception 'a day could not be emptied'; end if;
  -- A failed save leaves the day as it was.
  begin
    perform public.save_race_plan_day(plan, today, jsonb_build_array((days -> 0) || '{"effort_low":9}'));
    raise exception 'accepted an effort from 9 to 8';
  exception when check_violation then null;
  end;
  select count(*) into n from public.race_plan_sessions where date = today and session_key = 'k2';
  if n <> 1 then raise exception 'a failed save changed the day'; end if;

  for bad in select * from (values
    ('a past day', today - 2, jsonb_build_array(one || jsonb_build_object('date', today - 2))),
    ('a day after the plan', today + 21, jsonb_build_array(one || jsonb_build_object('date', today + 21))),
    ('a session for another day', today + 3, jsonb_build_array(one)),
    ('no day', null::date, '[]'::jsonb),
    ('no list', today + 2, '{}'::jsonb),
    ('rest with a run', today + 2, jsonb_build_array(one, one || '{"key":"y","kind":"rest"}')),
    ('a run with exercises', today + 2, jsonb_build_array(one || '{"exercises":[{"exercise_id":"40000000-0000-0000-0000-000000000001","sets":3}]}')),
    ('three sessions', today + 2, jsonb_build_array(one, one || '{"key":"y"}', one || '{"key":"w"}')),
    ('the same key twice', today + 2, jsonb_build_array(one, one)),
    ('someone else''s exercise', today + 2, jsonb_build_array(one || '{"kind":"workout","exercises":[{"exercise_id":"40000000-0000-0000-0000-00000000000b","sets":3}]}')),
    ('minutes on a workout', today + 2, jsonb_build_array(one || '{"kind":"workout","minutes":30}')),
    ('601 minutes', today + 2, jsonb_build_array(one || '{"minutes":601}')),
    ('half an effort range', today + 2, jsonb_build_array(one || '{"effort_low":3}')),
    ('effort 11', today + 2, jsonb_build_array(one || '{"effort_low":3,"effort_high":11}')),
    ('25 o''clock', today + 2, jsonb_build_array(one || '{"start_time":"25:00"}')),
    ('a long note', today + 2, jsonb_build_array(one || jsonb_build_object('note', repeat('a', 301)))),
    ('an unknown kind of run', today + 2, jsonb_build_array(one || '{"run_kind":"tempo"}'))
  ) as v(what, on_day, sessions) loop
    begin
      perform public.save_race_plan_day(plan, bad.on_day, bad.sessions);
    exception when others then
      if sqlstate in ('22023', '23514', '23505', '42501', 'P0002') then continue; end if;
      raise;
    end;
    raise exception 'accepted %', bad.what;
  end loop;
  perform public.save_race_plan_day(plan, today + 2, jsonb_build_array(one || '{"minutes":600,"effort_low":1,"effort_high":10,"start_time":"23:59"}'));

  -- Ending: earlier days stay, ending later again does not make it longer, and no day from then on can be changed.
  perform public.end_race_plan(plan, today + 5);
  perform public.end_race_plan(plan, today + 9);
  select count(*) into n from public.race_plans where id = plan and ended_on = today + 5;
  if n <> 1 then raise exception 'the plan was not ended on the day asked for'; end if;
  begin
    perform public.save_race_plan_day(plan, today + 5, '[]');
    raise exception 'changed a day after the end';
  exception when no_data_found then null;
  end;
  begin
    perform public.end_race_plan(plan, today - 2);
    raise exception 'ended a plan in the past';
  exception when invalid_parameter_value then null;
  end;
  -- The next one can start on that day. One that has not started is gone when it is ended.
  plan := public.start_race_plan(jsonb_build_object('name', 'Base', 'starts_on', today + 5, 'ends_on', today + 11), '[]');
  perform public.end_race_plan(plan, today);
  if exists (select 1 from public.race_plans where id = plan) then raise exception 'a plan that never started was kept'; end if;

  for bad in select * from (values
    ('a plan in the past', jsonb_build_object('starts_on', today - 2)),
    ('no start', '{"starts_on":null}'::jsonb),
    ('no name', '{"name":"  "}'::jsonb),
    ('six days', jsonb_build_object('ends_on', today + 35)),
    ('211 days', jsonb_build_object('ends_on', today + 240)),
    ('a race after the end', jsonb_build_object('race_date', today + 60, 'race_m', 5000)),
    ('a race without a distance', jsonb_build_object('race_date', today + 40)),
    ('an unknown origin', '{"origin":"ai"}'::jsonb)
  ) as v(what, change) loop
    begin
      perform public.start_race_plan(jsonb_build_object('name', 'Bad', 'starts_on', today + 30, 'ends_on', today + 50) || bad.change, '[]');
    exception when invalid_parameter_value or check_violation or not_null_violation then continue;
    end;
    raise exception 'started a plan with %', bad.what;
  end loop;
  -- One bad day, and nothing of the plan is there.
  begin
    perform public.start_race_plan(jsonb_build_object('name', 'Half', 'starts_on', today + 30, 'ends_on', today + 50), jsonb_build_array(one));
    raise exception 'accepted a session outside the plan';
  exception when invalid_parameter_value then null;
  end;
  if exists (select 1 from public.race_plans where name in ('Bad', 'Half')) then raise exception 'a failed start left a plan'; end if;

  -- Someone else's plan
  begin
    perform public.save_race_plan_day(b_plan, today, '[]');
    raise exception 'RLS FAIL: user A changed user B''s day';
  exception when no_data_found then null;
  end;
  begin
    perform public.add_race_plan_sessions(b_plan, '[]');
    raise exception 'RLS FAIL: user A reached user B''s plan';
  exception when no_data_found then null;
  end;
  perform public.end_race_plan(b_plan, today);
  begin
    insert into public.race_plan_sessions (plan_id, date, position, session_key, kind, name) values (b_plan, today + 1, 0, 'x', 'run', 'x');
    raise exception 'RLS FAIL: a session in user B''s plan';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.race_plan_exercises (session_id, position, exercise_id, sets) values (b_session, 0, '40000000-0000-0000-0000-000000000001', 3);
    raise exception 'RLS FAIL: an exercise in user B''s session';
  exception when insufficient_privilege then null;
  end;
  delete from public.race_plans where user_id = user_b;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'RLS FAIL: user A deleted user B''s plan'; end if;
end $$;

set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
do $$
declare n integer;
begin
  begin
    select (select count(*) from public.race_plans) + (select count(*) from public.race_plan_sessions) + (select count(*) from public.race_plan_exercises) into n;
    if n <> 0 then raise exception 'RLS FAIL: anon sees % rows', n; end if;
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.start_race_plan('{}', '[]');
    raise exception 'anon may call start_race_plan';
  exception when insufficient_privilege then null;
  end;
end $$;

reset role;
do $$
declare
  user_b constant uuid := '00000000-0000-0000-0000-00000000000b';
  n integer;
begin
  select count(*) into n from public.race_plans p join public.race_plan_sessions s on s.plan_id = p.id where p.user_id = user_b and p.ended_on is null;
  if n <> 1 then raise exception 'user B''s plan did not survive user A'; end if;
  delete from auth.users where id = user_b;
  select (select count(*) from public.race_plans where user_id = user_b) + (select count(*) from public.race_plan_sessions where user_id = user_b) into n;
  if n <> 0 then raise exception 'plans outlived their account'; end if;
end $$;

rollback;

select 'race_plans: all checks passed' as result;
