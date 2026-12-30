-- Deleting an account: every row of the user goes, in every table, and nobody else's does. It is refused while the
-- user still has photos, because deleting them here would leave the files in storage.
-- A new table with user data fails this test until a row for it is added below.
-- Everything happens inside a transaction that is rolled back.
begin;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'rls-a@test.local'),
  ('00000000-0000-0000-0000-00000000000b', 'rls-b@test.local');

-- One row in every table for each user, as the database owner.
do $$
declare
  u uuid;
  food uuid; exercise uuid; workout uuid; meal uuid; message uuid; plan uuid; plan_session uuid;
begin
  foreach u in array array['00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000b']::uuid[] loop
    insert into public.ai_usage (user_id, route, model, input_tokens, output_tokens) values (u, 'capture', 'test', 1, 1);
    insert into public.foods (owner_id, source, name, kcal_per_100) values (u, 'manual', 'Own soup', 50) returning id into food;
    insert into public.food_portions (food_id, label, amount) values (food, '1 bowl', 300);
    insert into public.meal_logs (user_id, meal_type) values (u, 'lunch') returning id into meal;
    insert into public.meal_items (user_id, meal_log_id, food_id, name, amount, basis_unit, kcal, numbers_from)
      values (u, meal, food, 'Own soup', 300, 'g', 150, 'database');
    -- An own exercise used in a set: its foreign key forbids deleting it while the set is there.
    insert into public.exercises (owner_id, source, name, kind, main_muscle) values (u, 'user', 'Own press', 'weight_reps', (public.muscle_ids())[1])
      returning id into exercise;
    insert into public.workouts (user_id, started_at, ended_at) values (u, now(), now()) returning id into workout;
    insert into public.workout_sets (user_id, workout_id, exercise_id, exercise_position, set_position, reps)
      values (u, workout, exercise, 0, 0, 5);
    insert into public.captures (user_id, input_text, model, draft, meal_log_id, workout_id) values (u, 'soup', 'test', '{}', meal, workout);
    insert into public.daily_targets (user_id, effective_from, kcal, protein_g, carbs_g, fat_g, sex, birth_date, height_cm, weight_kg, activity, goal, weekly_lb)
      values (u, '2026-12-01', 2200, 120, 250, 70, 'unspecified', '1990-01-01', 170, 70, 'light', 'maintain', 0);
    insert into public.training_plans (user_id, effective_from) values (u, '2026-12-01') returning id into plan;
    insert into public.training_plan_sessions (user_id, plan_id, weekday, position, session_key, kind, name)
      values (u, plan, 1, 0, 'k1', 'workout', 'Push') returning id into plan_session;
    insert into public.training_plan_exercises (user_id, session_id, position, exercise_id, sets) values (u, plan_session, 0, exercise, 3);
    insert into public.training_plan_changes (user_id, date, session_key) values (u, '2026-12-07', 'k1');
    insert into public.coach_messages (user_id, role, content) values (u, 'user', 'Hello') returning id into message;
    insert into public.coach_messages (user_id, role, content, reply_to) values (u, 'coach', 'Hi', message);
    insert into public.body_weights (user_id, day, weight_kg) values (u, '2026-12-30', 80);
    insert into public.coach_state (user_id, eating_concern_at) values (u, now());
    insert into public.check_ins (user_id, asked_on, day, asks_food, asks_training) values (u, '2026-12-01', '2026-12-01', true, false);
    insert into public.target_suggestions (user_id, week_start, kind, decision, before, after)
      values (u, '2026-11-30', 'protein', 'not_now', '{}', '{}');
    insert into storage.objects (bucket_id, name, owner_id) values ('labels', u || '/' || food || '.jpg', u::text);
  end loop;
end $$;

-- How many rows each table holds for a user. food_portions has no user column: a portion belongs to its food's owner.
create function pg_temp.rows_of(u uuid) returns table (tbl text, n bigint) language plpgsql as $$
declare t record;
begin
  for t in
    select c.relname as name,
           (select a.attname from pg_attribute a
             where a.attrelid = c.oid and not a.attisdropped
               and (a.attname in ('user_id', 'owner_id') or (c.relname = 'profiles' and a.attname = 'id'))) as col
      from pg_class c
     where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p')
  loop
    tbl := t.name;
    if t.name = 'food_portions' then
      select count(*) into n from public.food_portions p join public.foods f on f.id = p.food_id where f.owner_id = u;
    elsif t.col is null then
      raise exception 'FAIL: % has no user column this test knows. If it holds user data, cover it here', t.name;
    else
      execute format('select count(*) from public.%I where %I = $1', t.name, t.col) into n using u;
    end if;
    return next;
  end loop;
end $$;
create temp table before_b as select * from pg_temp.rows_of('00000000-0000-0000-0000-00000000000b');
create temp table totals as select (select count(*) from public.food_portions) as portions;

do $$
declare missing text;
begin
  select string_agg(tbl, ', ') into missing from pg_temp.rows_of('00000000-0000-0000-0000-00000000000a') where n = 0;
  if missing is not null then raise exception 'FAIL: this test puts no row in: %', missing; end if;

  -- Whatever the order of the deletes, a user's rows must not outlive them.
  select string_agg(conrelid::regclass || '.' || conname, ', ') into missing
    from pg_constraint where contype = 'f' and confrelid = 'auth.users'::regclass
     and connamespace = 'public'::regnamespace and confdeltype <> 'c';
  if missing is not null then raise exception 'FAIL: not "on delete cascade" from auth.users: %', missing; end if;

  -- The app empties only the labels bucket before it deletes an account (apps/mobile/src/lib/delete-account.ts).
  select string_agg(id, ', ') into missing from storage.buckets where id <> 'labels';
  if missing is not null then raise exception 'FAIL: the app must also empty: %', missing; end if;
end $$;

-- Only for someone signed in
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
do $$
begin
  perform public.delete_my_account();
  raise exception 'FAIL: anon could call delete_my_account';
exception when insufficient_privilege then null;
end $$;
reset role;

set local role authenticated;
select set_config('request.jwt.claims', '{"role":"authenticated"}', true);
do $$
begin
  perform public.delete_my_account();
  raise exception 'FAIL: deleted without knowing who asked';
exception when insufficient_privilege then null;
end $$;

-- A still has a photo: refused, and nothing is gone
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}', true);
do $$
begin
  perform public.delete_my_account();
  raise exception 'FAIL: deleted while a photo is still stored';
exception when object_not_in_prerequisite_state then null;
end $$;
reset role;

do $$
begin
  if exists (select 1 from pg_temp.rows_of('00000000-0000-0000-0000-00000000000a') where n = 0) then
    raise exception 'FAIL: a refused deletion removed rows';
  end if;
end $$;

-- The Storage API has removed A's photo; B's is still there. (Supabase blocks this delete in SQL, so where that is so
-- the photo is moved to B's folder instead.)
do $$
begin
  delete from storage.objects where name like '00000000-0000-0000-0000-00000000000a/%';
exception when others then
  update storage.objects
     set name = '00000000-0000-0000-0000-00000000000b/moved.jpg', owner_id = '00000000-0000-0000-0000-00000000000b'
   where name like '00000000-0000-0000-0000-00000000000a/%';
end $$;

set local role authenticated;
select public.delete_my_account();
-- Asking again, as after a lost answer, is not an error
select public.delete_my_account();
reset role;

do $$
declare
  a constant uuid := '00000000-0000-0000-0000-00000000000a';
  b constant uuid := '00000000-0000-0000-0000-00000000000b';
  found text;
begin
  if exists (select 1 from auth.users where id = a) then raise exception 'FAIL: the account is still there'; end if;
  select string_agg(tbl, ', ') into found from pg_temp.rows_of(a) where n > 0;
  if found is not null then raise exception 'FAIL: rows left in: %', found; end if;
  if (select count(*) from public.food_portions) <> (select portions - 1 from totals) then
    raise exception 'FAIL: the portion of A''s food is left, or another one is gone';
  end if;

  if not exists (select 1 from auth.users where id = b) then raise exception 'FAIL: B''s account is gone'; end if;
  select string_agg(tbl, ', ') into found
    from pg_temp.rows_of(b) now_b join before_b using (tbl) where now_b.n <> before_b.n;
  if found is not null then raise exception 'FAIL: B''s rows changed in: %', found; end if;
end $$;

rollback;

select 'delete_account: all checks passed' as result;
