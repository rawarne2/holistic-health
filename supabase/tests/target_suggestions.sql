-- Checks target_suggestions and decide_target_suggestion: own rows only, one decision a week, an approval sent
-- twice changes the targets once, and nothing past the limits. Run after the migration. Everything is rolled back.
begin;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'rls-a@test.local'),
  ('00000000-0000-0000-0000-00000000000b', 'rls-b@test.local');
insert into public.daily_targets (user_id, effective_from, kcal, protein_g, carbs_g, fat_g, sex, birth_date, height_cm, weight_kg, activity, goal, weekly_lb)
select id, '2026-01-01', 2000, 160, 190, 65, 'male', '1996-01-01', 178, 80, 'moderate', 'lose', 1 from auth.users where email like 'rls-%@test.local';

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}', true);

do $$
declare
  user_b constant uuid := '00000000-0000-0000-0000-00000000000b';
  today constant date := (now() at time zone 'utc')::date;
  got text;
  n integer;
  bad record;
begin
  -- Nothing past the limits, and nothing is remembered when it is refused.
  for bad in
    select * from (values
      ('over 10% more',            'pace',    2210, 160, 242),
      ('fewer calories',           'pace',    1900, 160, 165),
      ('a pace that moves protein','pace',    2200, 150, 250),
      ('protein under 1.2 a kg',   'protein', 2000,  90, 260),
      ('more protein',             'protein', 2000, 170, 180),
      ('protein with fewer kcal',  'protein', 1900, 130, 195),
      ('carbs that do not add up', 'protein', 2000, 130, 300),
      ('an unknown kind',          'fasting', 2000, 130, 220)
    ) as t(label, kind, kcal, protein, carbs)
  loop
    begin
      perform public.decide_target_suggestion('2026-12-21', today, bad.kind, true, bad.kcal, bad.protein, bad.carbs);
    exception when invalid_parameter_value then continue;
    end;
    raise exception 'accepted: %', bad.label;
  end loop;
  begin
    perform public.decide_target_suggestion('2026-12-21', today - 5, 'protein', true, 2000, 130, 220);
    raise exception 'targets were changed in the past';
  exception when invalid_parameter_value then null;
  end;
  -- Neither yes nor no: not taken for "not now", which would use up the week's suggestion.
  begin
    perform public.decide_target_suggestion('2026-12-21', today, 'protein', null, 2000, 130, 220);
    raise exception 'a missing decision was accepted';
  exception when invalid_parameter_value then null;
  end;
  select count(*) into n from public.target_suggestions;
  if n <> 0 then raise exception 'a refused suggestion was remembered'; end if;
  select count(*) into n from public.daily_targets;
  if n <> 1 then raise exception 'a refused suggestion changed the targets'; end if;

  -- Approved, twice, and then "not now": the first decision stands and the targets change once.
  got := public.decide_target_suggestion('2026-12-21', today, 'protein', true, 2000, 130, 220);
  if got <> 'approved' then raise exception 'expected approved, got %', got; end if;
  got := public.decide_target_suggestion('2026-12-21', today, 'protein', true, 2000, 130, 220);
  if got <> 'approved' then raise exception 'the second approval answered %', got; end if;
  got := public.decide_target_suggestion('2026-12-21', today, 'protein', false, 2000, 130, 220);
  if got <> 'approved' then raise exception 'not now undid an approval'; end if;
  select count(*) into n from public.daily_targets where protein_g = 130 and carbs_g = 220 and kcal = 2000 and fat_g = 65 and effective_from = today and is_custom;
  if n <> 1 then raise exception 'the new targets were not saved once'; end if;
  select count(*) into n from public.daily_targets;
  if n <> 2 then raise exception 'user A has % target rows, expected 2', n; end if;

  -- Not now is remembered and changes nothing.
  got := public.decide_target_suggestion('2026-12-14', today, 'pace', false, 2200, 130, 270);
  if got <> 'not_now' then raise exception 'expected not_now, got %', got; end if;
  select count(*) into n from public.daily_targets where kcal <> 2000;
  if n <> 0 then raise exception 'not now changed the targets'; end if;

  -- Another user's rows.
  begin
    insert into public.target_suggestions (user_id, week_start, kind, decision, before, after) values (user_b, '2026-12-21', 'pace', 'not_now', '{}', '{}');
    raise exception 'RLS FAIL: user A wrote as user B';
  exception when insufficient_privilege then null;
  end;
end $$;

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000b","role":"authenticated"}', true);
do $$
declare n integer;
begin
  select count(*) into n from public.target_suggestions;
  if n <> 0 then raise exception 'RLS FAIL: user B sees user A''s decisions'; end if;
  select count(*) into n from public.daily_targets where protein_g = 160;
  if n <> 1 then raise exception 'user B''s targets were changed'; end if;
end $$;

set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
do $$
begin
  begin
    perform public.decide_target_suggestion('2026-12-21', current_date, 'protein', true, 2000, 130, 220);
    raise exception 'anon could decide';
  exception when insufficient_privilege then null;
  end;
end $$;

rollback;

select 'target_suggestions: all checks passed' as result;
