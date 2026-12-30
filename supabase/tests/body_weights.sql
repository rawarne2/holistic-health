-- Checks body_weights: own rows only, one a day, 35 to 300 kg, and a weight in pounds that comes back the same.
-- Run after the body_weights migration. Everything is rolled back.
begin;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'rls-a@test.local'),
  ('00000000-0000-0000-0000-00000000000b', 'rls-b@test.local');
insert into public.body_weights (user_id, day, weight_kg) values
  ('00000000-0000-0000-0000-00000000000b', '2026-12-30', 80);

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}', true);

do $$
declare
  user_a constant uuid := '00000000-0000-0000-0000-00000000000a';
  user_b constant uuid := '00000000-0000-0000-0000-00000000000b';
  n integer;
  kg numeric;
  bad numeric;
begin
  select count(*) into n from public.body_weights;
  if n <> 0 then raise exception 'RLS FAIL: user A sees % weights of others', n; end if;

  -- 165.3 lb, as the app sends it.
  insert into public.body_weights (day, weight_kg) values ('2026-12-30', 74.9788);
  select weight_kg into kg from public.body_weights where day = '2026-12-30';
  if kg <> 74.9788 or round(kg / 0.45359237, 1) <> 165.3 then raise exception 'the weight changed: %', kg; end if;

  begin
    insert into public.body_weights (day, weight_kg) values ('2026-12-30', 75);
    raise exception 'two weights on one day';
  exception when unique_violation then null;
  end;
  -- Saving the day again replaces it.
  insert into public.body_weights (day, weight_kg) values ('2026-12-30', 75)
    on conflict (user_id, day) do update set weight_kg = excluded.weight_kg;
  select count(*), max(weight_kg) into n, kg from public.body_weights;
  if n <> 1 or kg <> 75 then raise exception 'saving again: % rows, % kg', n, kg; end if;

  foreach bad in array array[34.9, 300.1, 0, -70, null] loop
    begin
      insert into public.body_weights (day, weight_kg) values ('2026-12-01', bad);
    exception when check_violation or not_null_violation then continue;
    end;
    raise exception 'accepted % kg', bad;
  end loop;
  insert into public.body_weights (day, weight_kg) values ('2026-12-01', 35), ('2026-12-02', 300);

  update public.body_weights set weight_kg = 70 where user_id = user_b;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'RLS FAIL: user A changed user B''s weight'; end if;
  delete from public.body_weights where user_id = user_b;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'RLS FAIL: user A deleted user B''s weight'; end if;
  begin
    insert into public.body_weights (user_id, day, weight_kg) values (user_b, '2026-12-20', 70);
    raise exception 'RLS FAIL: user A wrote as user B';
  exception when insufficient_privilege then null;
  end;
  begin
    update public.body_weights set user_id = user_b where user_id = user_a and day = '2026-12-01';
    raise exception 'RLS FAIL: user A gave a weight to user B';
  exception when insufficient_privilege then null;
  end;

  delete from public.body_weights where user_id = user_a and day = '2026-12-30';
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'user A could not delete their own weight'; end if;
end $$;

set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
do $$
declare n integer;
begin
  begin
    select count(*) into n from public.body_weights;
    if n <> 0 then raise exception 'RLS FAIL: anon sees % weights', n; end if;
  exception when insufficient_privilege then null;
  end;
end $$;

reset role;
do $$
declare n integer;
begin
  select count(*) into n from public.body_weights where user_id = '00000000-0000-0000-0000-00000000000b' and weight_kg = 80;
  if n <> 1 then raise exception 'user B''s weight did not survive user A'; end if;
  -- Deleting the account deletes its weights.
  delete from auth.users where id = '00000000-0000-0000-0000-00000000000b';
  select count(*) into n from public.body_weights where user_id = '00000000-0000-0000-0000-00000000000b';
  if n <> 0 then raise exception 'weights outlived their account'; end if;
end $$;

rollback;

select 'body_weights: all checks passed' as result;
