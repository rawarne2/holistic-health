-- Checks food_nutrients: read with the food it belongs to, and written from the app only for your own foods.
-- Run after the food_nutrients_own_foods migration. Everything is rolled back.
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
  theirs constant uuid := '20000000-0000-0000-0000-00000000000b';
  bad jsonb;
  n integer;
  iron numeric;
begin
  select (per_100 ->> 'iron_mg')::numeric into iron from public.food_nutrients where food_id = egg;
  if iron is distinct from 1.75 then raise exception 'FAIL: the shared egg has % mg iron', iron; end if;
  select count(*) into n from public.food_nutrients where food_id = '20000000-0000-0000-0000-00000000000b';
  if n <> 0 then raise exception 'RLS FAIL: A sees the nutrients of B''s food'; end if;

  -- Shared foods, and those of someone else, cannot be written.
  begin
    insert into public.food_nutrients (food_id, per_100) values (milk, '{"iron_mg": 99}');
    raise exception 'RLS FAIL: A wrote nutrients of a shared food';
  exception when insufficient_privilege then null; end;
  begin
    insert into public.food_nutrients (food_id, per_100) values (egg, '{"iron_mg": 99}')
      on conflict (food_id) do update set per_100 = excluded.per_100;
    raise exception 'RLS FAIL: A replaced nutrients of a shared food';
  exception when insufficient_privilege then null; end;
  begin
    insert into public.food_nutrients (food_id, per_100) values (theirs, '{"iron_mg": 99}');
    raise exception 'RLS FAIL: A wrote nutrients of B''s food';
  exception when insufficient_privilege then null; end;
  update public.food_nutrients set per_100 = '{}' where food_id in (egg, theirs);
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'RLS FAIL: A changed nutrients of a food that is not theirs'; end if;
  delete from public.food_nutrients where food_id in (egg, theirs);
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'RLS FAIL: A deleted nutrients of a food that is not theirs'; end if;

  -- Your own can be.
  insert into public.food_nutrients (food_id, per_100) values (own_food, '{"iron_mg": 1.2, "vitamin_d_mcg": 0}');
  update public.food_nutrients set per_100 = '{"iron_mg": 2.4}' where food_id = own_food;
  select (per_100 ->> 'iron_mg')::numeric into iron from public.food_nutrients where food_id = own_food;
  if iron is distinct from 2.4 then raise exception 'FAIL: A''s own food has % mg iron', iron; end if;
  begin
    update public.food_nutrients set food_id = milk where food_id = own_food;
    raise exception 'RLS FAIL: A moved nutrients to a shared food';
  exception when insufficient_privilege then null; end;

  -- Only amounts, under keys with their unit, that 100 g of food can hold.
  foreach bad in array array[
    '[]', '"iron"', 'null', '{"iron_mg": "2"}', '{"iron_mg": null}', '{"iron_mg": {"a": 1}}', '{"iron_mg": -0.1}', '{"iron_mg": 100001}',
    '{"vitamin_b12_mcg": 100000001}', '{"iron": 2}', '{"Iron_mg": 2}', '{"iron_mg": 2, "note": "hello"}'
  ]::jsonb[] loop
    begin
      update public.food_nutrients set per_100 = bad where food_id = own_food;
      raise exception 'FAIL: % was accepted', bad;
    exception when check_violation then null; end;
  end loop;
  begin
    update public.food_nutrients
      set per_100 = (select jsonb_object_agg('nutrient_' || i || '_mg', 1) from generate_series(1, 500) i)
      where food_id = own_food;
    raise exception 'FAIL: a very long list was accepted';
  exception when check_violation then null; end;
  update public.food_nutrients set per_100 = '{"iron_mg": 100000, "vitamin_b12_mcg": 100000000}' where food_id = own_food;

  delete from public.food_nutrients where food_id = own_food;
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'FAIL: A could not delete the nutrients of their own food'; end if;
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
do $$
begin
  insert into public.food_nutrients (food_id, per_100) values ('10000000-0000-0000-0000-000000000002', '{"iron_mg": 1}');
  raise exception 'RLS FAIL: anon can write food_nutrients';
exception when insufficient_privilege then null;
end $$;

reset role;
do $$
declare n integer;
begin
  -- They go with their food.
  delete from public.foods where id = '10000000-0000-0000-0000-000000000001';
  select count(*) into n from public.food_nutrients where food_id = '10000000-0000-0000-0000-000000000001';
  if n <> 0 then raise exception 'FAIL: nutrients outlived their food'; end if;
end $$;

rollback;

select 'food_nutrients: all checks passed' as result;
