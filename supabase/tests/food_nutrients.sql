-- Checks food_nutrients: read with the food it belongs to, and never written from the app.
-- Run after the food_nutrients migration. Everything is rolled back.
begin;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'rls-a@test.local'),
  ('00000000-0000-0000-0000-00000000000b', 'rls-b@test.local');
insert into public.foods (id, source, source_ref, name, kcal_per_100) values
  ('10000000-0000-0000-0000-000000000001', 'usda_sr_legacy', 'test-egg', 'Zzqxegg', 143),
  ('10000000-0000-0000-0000-000000000002', 'usda_sr_legacy', 'test-milk', 'Zzqxmilk', 61);
insert into public.foods (id, owner_id, source, name, kcal_per_100) values
  ('20000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 'manual', 'Zzqx soup', 40),
  ('20000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000b', 'manual', 'Zzqx bar', 380);

-- The backfill writes with the secret key, and may run again.
set local role service_role;
insert into public.food_nutrients (food_id, per_100) values
  ('10000000-0000-0000-0000-000000000001', '{"iron_mg": 1}'),
  ('20000000-0000-0000-0000-00000000000b', '{"iron_mg": 9}');
insert into public.food_nutrients (food_id, per_100) values ('10000000-0000-0000-0000-000000000001', '{"iron_mg": 1.75}')
  on conflict (food_id) do update set per_100 = excluded.per_100;
do $$
begin
  insert into public.food_nutrients (food_id, per_100) values ('10000000-0000-0000-0000-000000000002', '[1.75]');
  raise exception 'FAIL: per_100 is not an object';
exception when check_violation then null;
end $$;
reset role;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}', true);

do $$
declare
  egg constant uuid := '10000000-0000-0000-0000-000000000001';
  milk constant uuid := '10000000-0000-0000-0000-000000000002';
  own_food constant uuid := '20000000-0000-0000-0000-00000000000a';
  n integer;
  iron numeric;
begin
  select (per_100 ->> 'iron_mg')::numeric into iron from public.food_nutrients where food_id = egg;
  if iron is distinct from 1.75 then raise exception 'FAIL: the shared egg has % mg iron', iron; end if;
  select count(*) into n from public.food_nutrients where food_id = '20000000-0000-0000-0000-00000000000b';
  if n <> 0 then raise exception 'RLS FAIL: A sees the nutrients of B''s food'; end if;

  begin
    insert into public.food_nutrients (food_id, per_100) values (milk, '{"iron_mg": 99}');
    raise exception 'RLS FAIL: A wrote nutrients of a shared food';
  exception when insufficient_privilege then null; end;
  begin
    insert into public.food_nutrients (food_id, per_100) values (own_food, '{"iron_mg": 99}');
    raise exception 'RLS FAIL: A wrote nutrients from the app';
  exception when insufficient_privilege then null; end;
  begin
    update public.food_nutrients set per_100 = '{}' where food_id = egg;
    raise exception 'RLS FAIL: A changed nutrients of a shared food';
  exception when insufficient_privilege then null; end;
  begin
    delete from public.food_nutrients where food_id = egg;
    raise exception 'RLS FAIL: A deleted nutrients of a shared food';
  exception when insufficient_privilege then null; end;
end $$;

set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
do $$
declare n integer;
begin
  select count(*) into n from public.food_nutrients;
  raise exception 'RLS FAIL: anon can read food_nutrients';
exception when insufficient_privilege then null;
end $$;

reset role;
do $$
declare n integer;
begin
  -- Even if the table's grants were ever widened, row-level security has no policy that lets anyone write.
  select count(*) into n from pg_policies where schemaname = 'public' and tablename = 'food_nutrients' and cmd <> 'SELECT';
  if n <> 0 then raise exception 'FAIL: food_nutrients has a policy to write'; end if;
  -- They go with their food.
  delete from public.foods where id = '10000000-0000-0000-0000-000000000001';
  select count(*) into n from public.food_nutrients where food_id = '10000000-0000-0000-0000-000000000001';
  if n <> 0 then raise exception 'FAIL: nutrients outlived their food'; end if;
end $$;

rollback;

select 'food_nutrients: all checks passed' as result;
