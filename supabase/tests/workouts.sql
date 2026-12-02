-- Checks slice 6: exercises, workouts, sets, save_workout, exercise search and matching,
-- last_sets, muscle_sets, and captures linked to workouts. Run after the workouts migration.
begin;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'rls-a@test.local'),
  ('00000000-0000-0000-0000-00000000000b', 'rls-b@test.local');

insert into public.exercises (id, owner_id, source, source_ref, name, kind, body_part, equipment, main_muscle, secondary_muscles) values
  ('40000000-0000-0000-0000-000000000001', null, 'exercisedb', 'test-zzqx-barbell-bench', 'Zzqx barbell bench press', 'weight_reps', 'chest', 'barbell', 'mid_chest', '{upper_chest,triceps_lateral_head}'),
  ('40000000-0000-0000-0000-000000000002', null, 'exercisedb', 'test-zzqx-dumbbell-bench', 'Zzqx dumbbell bench press', 'weight_reps', 'chest', 'dumbbell', 'mid_chest', '{upper_chest,triceps_lateral_head}'),
  ('40000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000b', 'user', null, 'Zzqx secret press', 'weight_reps', null, null, 'chest', '{}');

-- B's workout and set, written as the table owner so A can try to reach them.
insert into public.workouts (id, user_id, started_at, ended_at) values
  ('50000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000b', now() - interval '2 hours', now() - interval '1 hour');
insert into public.workout_sets (user_id, workout_id, exercise_id, exercise_position, set_position, reps, weight) values
  ('00000000-0000-0000-0000-00000000000b', '50000000-0000-0000-0000-00000000000b', '40000000-0000-0000-0000-00000000000b', 0, 0, 5, 100);

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}', true);

do $$
declare
  user_a constant uuid := '00000000-0000-0000-0000-00000000000a';
  barbell constant uuid := '40000000-0000-0000-0000-000000000001';
  dumbbell constant uuid := '40000000-0000-0000-0000-000000000002';
  b_exercise constant uuid := '40000000-0000-0000-0000-00000000000b';
  b_workout constant uuid := '50000000-0000-0000-0000-00000000000b';
  one_set constant jsonb := '[{"exercise_id":"40000000-0000-0000-0000-000000000001","new_exercise":null,"sets":[
    {"reps":5,"weight":135,"weight_unit":"lb","seconds":null,"distance":null,"distance_unit":"mi","is_warmup":false,"logged_at":"2026-12-01T10:00:00Z"}]}]';
  n integer;
  w uuid;
  w_old uuid;
  w_day uuid;
  w_next uuid;
  cap uuid;
  top uuid;
  s numeric;
  s_barbell numeric;
  s_dumbbell numeric;
  day_end timestamptz := date_trunc('day', now()) - interval '1 day';
begin
  -- a workout with one library exercise (2 sets) and one new exercise (1 set)
  w := public.save_workout(null, now() - interval '1 hour', now(), null, '[
    {"exercise_id":"40000000-0000-0000-0000-000000000001","new_exercise":null,"sets":[
      {"reps":10,"weight":95,"weight_unit":"lb","seconds":null,"distance":null,"distance_unit":"mi","is_warmup":true,"logged_at":"2026-12-01T10:00:00Z"},
      {"reps":5,"weight":185,"weight_unit":"lb","seconds":null,"distance":null,"distance_unit":"mi","is_warmup":false,"logged_at":"2026-12-01T10:03:00Z"}]},
    {"exercise_id":null,"new_exercise":{"name":"Zzqx sled push","kind":"weight_reps","main_muscle":"quads","secondary_muscles":[]},"sets":[
      {"reps":1,"weight":200,"weight_unit":"kg","seconds":null,"distance":20,"distance_unit":"km","is_warmup":false,"logged_at":"2026-12-01T10:10:00Z"}]}
  ]'::jsonb);
  select count(*) into n from public.workouts;
  if n <> 1 then raise exception 'FAIL: expected 1 workout, got %', n; end if;
  select count(*) into n from public.workout_sets where workout_id = w;
  if n <> 3 then raise exception 'FAIL: expected 3 sets, got %', n; end if;
  select count(*) into n from public.exercises where owner_id = user_a and source = 'user' and name = 'Zzqx sled push';
  if n <> 1 then raise exception 'FAIL: expected 1 new exercise owned by A, got %', n; end if;
  select count(*) into n from public.workout_sets ws
   where ws.workout_id = w
     and ((ws.exercise_id = barbell and ws.exercise_position = 0 and ws.set_position = 1 and ws.weight = 185 and not ws.is_warmup)
          or (ws.exercise_id <> barbell and ws.exercise_position = 1 and ws.set_position = 0 and ws.weight_unit = 'kg' and ws.distance_unit = 'km'));
  if n <> 2 then raise exception 'FAIL: set positions or values were not stored as sent'; end if;

  -- saving again with the workout id rewrites it
  if public.save_workout(w, now() - interval '1 hour', now(), 'Push day', one_set) is distinct from w then
    raise exception 'FAIL: rewriting returned another id';
  end if;
  select count(*) into n from public.workout_sets where workout_id = w;
  if n <> 1 then raise exception 'FAIL: rewrite left % sets, expected 1', n; end if;
  select count(*) into n from public.workouts where id = w and name = 'Push day';
  if n <> 1 then raise exception 'FAIL: rewrite did not store the name'; end if;

  -- refused: no sets
  begin
    perform public.save_workout(null, now() - interval '1 hour', now(), null,
      '[{"exercise_id":"40000000-0000-0000-0000-000000000001","new_exercise":null,"sets":[]}]');
    raise exception 'FAIL: a workout without sets was saved';
  exception when sqlstate '22023' then null;
  end;

  -- refused: a start in the future
  begin
    perform public.save_workout(null, now() + interval '1 hour', now() + interval '2 hours', null, one_set);
    raise exception 'FAIL: a workout starting in the future was saved';
  exception when sqlstate '22023' then null;
  end;

  -- refused: ended before started
  begin
    perform public.save_workout(null, now() - interval '1 hour', now() - interval '2 hours', null, one_set);
    raise exception 'FAIL: a workout ending before it started was saved';
  exception when sqlstate '22023' or sqlstate '23514' then null;
  end;

  -- refused: an exercise owned by B is not visible to A, and nothing is written
  select count(*) into n from public.workouts;
  begin
    perform public.save_workout(null, now() - interval '1 hour', now(), null,
      '[{"exercise_id":"40000000-0000-0000-0000-00000000000b","new_exercise":null,"sets":[
        {"reps":5,"weight":100,"weight_unit":"lb","seconds":null,"distance":null,"distance_unit":"mi","is_warmup":false,"logged_at":"2026-12-01T10:00:00Z"}]}]');
    raise exception 'FAIL: A logged a set of B''s exercise';
  exception when sqlstate 'P0002' then null;
  end;
  if (select count(*) from public.workouts) <> n then raise exception 'FAIL: the refused workout was written'; end if;
  select count(*) into n from public.workout_sets where exercise_id = b_exercise;
  if n <> 0 then raise exception 'FAIL: a set of B''s exercise was written'; end if;

  -- refused: an unknown workout id (B's counts as unknown)
  begin
    perform public.save_workout(b_workout, now() - interval '1 hour', now(), null, one_set);
    raise exception 'FAIL: A rewrote B''s workout';
  exception when sqlstate 'P0002' then null;
  end;

  -- refused: a muscle that is not on the list
  begin
    perform public.save_workout(null, now() - interval '1 hour', now(), null,
      '[{"exercise_id":null,"new_exercise":{"name":"Zzqx pec thing","kind":"weight_reps","main_muscle":"pecs","secondary_muscles":[]},"sets":[
        {"reps":5,"weight":100,"weight_unit":"lb","seconds":null,"distance":null,"distance_unit":"mi","is_warmup":false,"logged_at":"2026-12-01T10:00:00Z"}]}]');
    raise exception 'FAIL: an exercise with main muscle pecs was saved';
  exception when sqlstate '23514' then null;
  end;

  -- refused: a new non-cardio exercise without a main muscle
  begin
    perform public.save_workout(null, now() - interval '1 hour', now(), null,
      '[{"exercise_id":null,"new_exercise":{"name":"Zzqx no muscle","kind":"weight_reps","main_muscle":null,"secondary_muscles":[]},"sets":[
        {"reps":5,"weight":100,"weight_unit":"lb","seconds":null,"distance":null,"distance_unit":"mi","is_warmup":false,"logged_at":"2026-12-01T10:00:00Z"}]}]');
    raise exception 'FAIL: a weight exercise without a main muscle was saved';
  exception when sqlstate '23514' then null;
  end;

  -- a direct insert into B's workout, or with B's exercise, is refused
  begin
    insert into public.workout_sets (workout_id, exercise_id, exercise_position, set_position, reps)
    values (b_workout, barbell, 0, 0, 5);
    raise exception 'FAIL: A added a set to B''s workout';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.workout_sets (workout_id, exercise_id, exercise_position, set_position, reps)
    values (w, b_exercise, 5, 0, 5);
    raise exception 'FAIL: A added a set of B''s exercise';
  exception when insufficient_privilege then null;
  end;

  -- A sees neither B's workouts, sets nor own exercises, and does see the shared exercises
  select count(*) into n from public.workouts where id = b_workout;
  if n <> 0 then raise exception 'FAIL: A can see B''s workout'; end if;
  select count(*) into n from public.workout_sets where workout_id = b_workout;
  if n <> 0 then raise exception 'FAIL: A can see B''s sets'; end if;
  select count(*) into n from public.exercises where id = b_exercise;
  if n <> 0 then raise exception 'FAIL: A can see B''s exercise'; end if;
  select count(*) into n from public.exercises where id in (barbell, dumbbell);
  if n <> 2 then raise exception 'FAIL: A sees % shared exercises, expected 2', n; end if;
  select count(*) into n from public.search_exercises('zzqx') where id = b_exercise;
  if n <> 0 then raise exception 'FAIL: search offered B''s exercise'; end if;

  -- matching: the barbell one ranks first and leads the dumbbell one by at least 0.08.
  -- The terms carry the zzqx marker so the check still holds once the real library is seeded.
  select m.id into top
    from public.match_exercises('[{"search_terms":["zzqx barbell bench press","zzqx bench press"],"equipment":"barbell"}]') m
   where m.rank = 1;
  if top is distinct from barbell then raise exception 'FAIL: barbell bench should rank first, got %', top; end if;
  select max(m.score) filter (where m.id = barbell), max(m.score) filter (where m.id = dumbbell)
    into s_barbell, s_dumbbell
    from public.match_exercises('[{"search_terms":["zzqx barbell bench press","zzqx bench press"],"equipment":" Barbell "}]') m;
  if s_dumbbell is null or s_barbell - s_dumbbell < 0.08 then
    raise exception 'FAIL: barbell % should beat dumbbell % by 0.08', s_barbell, s_dumbbell;
  end if;
  select count(*) into n from public.match_exercises('[{"search_terms":["zzqx secret press"],"equipment":null}]') m
   where m.id = b_exercise;
  if n <> 0 then raise exception 'FAIL: B''s exercise was offered to A'; end if;

  -- an exercise done before scores 0.05 more
  select m.score into s from public.match_exercises('[{"search_terms":["zzqx dumbbell bench press"],"equipment":null}]') m
   where m.id = dumbbell;
  perform public.save_workout(null, now() - interval '3 hours', now() - interval '2 hours', null,
    '[{"exercise_id":"40000000-0000-0000-0000-000000000002","new_exercise":null,"sets":[
      {"reps":8,"weight":50,"weight_unit":"lb","seconds":null,"distance":null,"distance_unit":"mi","is_warmup":false,"logged_at":"2026-12-01T10:00:00Z"}]}]');
  select m.score - s into s from public.match_exercises('[{"search_terms":["zzqx dumbbell bench press"],"equipment":null}]') m
   where m.id = dumbbell;
  if s is distinct from 0.05 then raise exception 'FAIL: done before should add 0.05, added %', s; end if;

  -- search and recents put what you have done first
  select r.id into top from public.search_exercises('zzqx bench press') r limit 1;
  if top is null or top not in (barbell, dumbbell) then raise exception 'FAIL: search should list a done exercise first, got %', top; end if;
  select count(*) into n from public.recent_exercises() r
   where r.id in (barbell, dumbbell) and r.times_done = 1;
  if n <> 2 then raise exception 'FAIL: recents should list both bench presses once each, got %', n; end if;

  -- last_sets: the newest workout with the exercise, unless it is excluded
  w_old := public.save_workout(null, now() - interval '30 days', now() - interval '30 days' + interval '1 hour', null, '[
    {"exercise_id":"40000000-0000-0000-0000-000000000001","new_exercise":null,"sets":[
      {"reps":3,"weight":225,"weight_unit":"lb","seconds":null,"distance":null,"distance_unit":"mi","is_warmup":false,"logged_at":"2026-11-01T10:00:00Z"},
      {"reps":3,"weight":230,"weight_unit":"lb","seconds":null,"distance":null,"distance_unit":"mi","is_warmup":false,"logged_at":"2026-11-01T10:05:00Z"}]}]');
  select count(*) into n from public.last_sets(array[barbell]) l where l.weight = 135;
  if n <> 1 or (select count(*) from public.last_sets(array[barbell])) <> 1 then
    raise exception 'FAIL: last_sets should return the newest workout''s one set';
  end if;
  select count(*) into n from public.last_sets(array[barbell], w) l where l.weight in (225, 230);
  if n <> 2 or (select count(*) from public.last_sets(array[barbell], w)) <> 2 then
    raise exception 'FAIL: last_sets should skip the excluded workout';
  end if;
  select count(*) into n from public.last_sets(array[barbell], w) l where l.set_position = 1 and l.weight = 230;
  if n <> 1 then raise exception 'FAIL: last_sets lost set positions'; end if;

  -- muscle_sets: a workout belongs to the day it started
  w_day := public.save_workout(null, day_end - interval '30 minutes', day_end + interval '30 minutes', null, one_set);
  w_next := public.save_workout(null, day_end, day_end + interval '1 hour', null, one_set);
  select count(*) into n from public.muscle_sets(day_end - interval '1 day', day_end) m where m.workout_id = w_day;
  if n <> 1 then raise exception 'FAIL: muscle_sets should include the workout started at 23:30'; end if;
  select count(*) into n from public.muscle_sets(day_end - interval '1 day', day_end) m where m.workout_id = w_next;
  if n <> 0 then raise exception 'FAIL: muscle_sets should exclude the workout started at the end'; end if;
  select count(*) into n from public.muscle_sets(day_end - interval '1 day', day_end) m
   where m.main_muscle = 'mid_chest' and m.secondary_muscles = '{upper_chest,triceps_lateral_head}' and not m.is_warmup;
  if n <> 1 then raise exception 'FAIL: muscle_sets should carry the exercise''s muscles'; end if;

  -- A links a capture to A's own workout, but not to B's
  insert into public.captures (input_text, model, draft) values ('zzqx bench 3x5', 'test-model', '{"kind":"workout"}')
  returning id into cap;
  update public.captures set workout_id = w where id = cap;
  select count(*) into n from public.captures where id = cap and workout_id = w;
  if n <> 1 then raise exception 'FAIL: capture was not linked to its workout'; end if;
  begin
    update public.captures set workout_id = b_workout where id = cap;
    raise exception 'FAIL: A linked a capture to B''s workout';
  exception when insufficient_privilege then null;
  end;

  raise notice 'workouts: all checks passed';
end $$;

select 'workouts: all checks passed' as result;
rollback;
