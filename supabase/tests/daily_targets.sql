-- Checks daily_targets: each user sees and changes only their own rows, and the safety limits hold
-- (calorie floor by sex, adults only, a pace that fits the goal, one row per day).
-- Run after the daily_targets migration. Everything is rolled back.
begin;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'rls-a@test.local'),
  ('00000000-0000-0000-0000-00000000000b', 'rls-b@test.local');

-- User B's row, written as the owner of the table.
insert into public.daily_targets
  (user_id, effective_from, kcal, protein_g, carbs_g, fat_g, sex, birth_date, height_cm, weight_kg, activity, goal, weekly_lb)
values
  ('00000000-0000-0000-0000-00000000000b', '2026-12-01', 2000, 120, 230, 65, 'female', '1990-01-01', 165, 65, 'light', 'maintain', 0);

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}', true);

do $$
declare
  user_a constant uuid := '00000000-0000-0000-0000-00000000000a';
  user_b constant uuid := '00000000-0000-0000-0000-00000000000b';
  n integer;
  bad record;
begin
  -- Own rows: insert (user_id defaults to the caller), read, upsert for the same day.
  insert into public.daily_targets
    (effective_from, kcal, protein_g, carbs_g, fat_g, sex, birth_date, height_cm, weight_kg, activity, goal, weekly_lb)
  values ('2026-12-01', 2710, 130, 345, 90, 'male', '1990-06-15', 180, 80, 'moderate', 'maintain', 0);

  insert into public.daily_targets
    (effective_from, kcal, protein_g, carbs_g, fat_g, sex, birth_date, height_cm, weight_kg, activity, goal, weekly_lb)
  values ('2026-12-01', 2210, 160, 225, 75, 'male', '1990-06-15', 180, 80, 'moderate', 'lose', 1)
  on conflict (user_id, effective_from) do update set kcal = excluded.kcal, goal = excluded.goal, weekly_lb = excluded.weekly_lb;

  select count(*) into n from public.daily_targets;
  if n <> 1 then raise exception 'user A sees % rows, expected only their own 1', n; end if;
  select kcal into n from public.daily_targets where user_id = user_a;
  if n <> 2210 then raise exception 'upsert: expected 2210 kcal, got %', n; end if;

  -- A second plain insert for the same day is rejected.
  begin
    insert into public.daily_targets
      (effective_from, kcal, protein_g, carbs_g, fat_g, sex, birth_date, height_cm, weight_kg, activity, goal, weekly_lb)
    values ('2026-12-01', 2300, 160, 225, 75, 'male', '1990-06-15', 180, 80, 'moderate', 'maintain', 0);
    raise exception 'a second row for the same day was accepted';
  exception when unique_violation then null;
  end;

  -- Another user's rows cannot be changed, deleted or created.
  update public.daily_targets set kcal = 1900 where user_id = user_b;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'RLS FAIL: user A updated user B''s targets'; end if;

  delete from public.daily_targets where user_id = user_b;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'RLS FAIL: user A deleted user B''s targets'; end if;

  begin
    insert into public.daily_targets
      (user_id, effective_from, kcal, protein_g, carbs_g, fat_g, sex, birth_date, height_cm, weight_kg, activity, goal, weekly_lb)
    values (user_b, '2026-12-02', 2000, 120, 230, 65, 'female', '1990-01-01', 165, 65, 'light', 'maintain', 0);
    raise exception 'RLS FAIL: user A inserted targets for user B';
  exception when insufficient_privilege then null;
  end;

  begin
    update public.daily_targets set user_id = user_b where user_id = user_a;
    raise exception 'RLS FAIL: user A gave their targets to user B';
  exception when insufficient_privilege then null;
  end;

  -- Rows the safety limits must reject.
  for bad in
    select * from (values
      ('male below the floor',        1490, 'male',        date '1990-06-15', 'maintain', 0::numeric),
      ('unspecified below the floor', 1490, 'unspecified', date '1990-06-15', 'maintain', 0),
      ('female below the floor',      1190, 'female',      date '1990-06-15', 'maintain', 0),
      ('one day under 18',            2000, 'male',        date '2008-12-24', 'maintain', 0),
      ('maintain with a pace',        2000, 'male',        date '1990-06-15', 'maintain', 0.5),
      ('losing 2 lb a week',          2000, 'male',        date '1990-06-15', 'lose',     2),
      ('losing with no pace',         2000, 'male',        date '1990-06-15', 'lose',     0),
      ('gaining 1 lb a week',         2000, 'male',        date '1990-06-15', 'gain',     1)
    ) as t(label, kcal, sex, birth_date, goal, weekly_lb)
  loop
    begin
      insert into public.daily_targets
        (effective_from, kcal, protein_g, carbs_g, fat_g, sex, birth_date, height_cm, weight_kg, activity, goal, weekly_lb)
      values ('2026-12-23', bad.kcal, 100, 150, 50, bad.sex, bad.birth_date, 175, 75, 'light', bad.goal, bad.weekly_lb);
      raise exception 'accepted: %', bad.label;
    exception when check_violation then null;
    end;
  end loop;

  -- Exactly on the limits is fine: 18 today, and the lowest calories for each sex.
  insert into public.daily_targets
    (effective_from, kcal, protein_g, carbs_g, fat_g, sex, birth_date, height_cm, weight_kg, activity, goal, weekly_lb)
  values
    ('2026-12-23', 1500, 100, 150, 50, 'male', '2008-12-23', 175, 75, 'light', 'lose', 1.5),
    ('2026-12-24', 1200, 100, 100, 40, 'female', '1990-06-15', 165, 65, 'sedentary', 'gain', 0.25);

  -- Remove targets: deletes every row of your own, and nobody else's.
  delete from public.daily_targets where user_id = user_a;
  get diagnostics n = row_count;
  if n <> 3 then raise exception 'delete: expected 3 own rows, got %', n; end if;
end $$;

-- Someone who is not signed in sees nothing.
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
do $$
declare n integer;
begin
  begin
    select count(*) into n from public.daily_targets;
    if n <> 0 then raise exception 'RLS FAIL: anon sees % rows', n; end if;
  exception when insufficient_privilege then null;
  end;
end $$;

reset role;
do $$
declare n integer;
begin
  select count(*) into n from public.daily_targets where user_id = '00000000-0000-0000-0000-00000000000b';
  if n <> 1 then raise exception 'user B''s row did not survive user A''s delete'; end if;
end $$;

rollback;

select 'daily_targets: all checks passed' as result;
