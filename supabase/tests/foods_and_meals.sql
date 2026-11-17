-- Checks slice 1's security and search. Run after the foods-and-meals migration is applied.
-- Everything happens inside a transaction that is rolled back.
begin;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'rls-a@test.local'),
  ('00000000-0000-0000-0000-00000000000b', 'rls-b@test.local');

insert into public.foods (id, source, source_ref, name, detail, kcal_per_100, protein_g_per_100, carbs_g_per_100, fat_g_per_100) values
  ('10000000-0000-0000-0000-000000000001', 'usda_sr_legacy', 'test-egg', 'Egg', 'whole, raw, fresh', 143, 12.56, 0.72, 9.51),
  ('10000000-0000-0000-0000-000000000002', 'usda_sr_legacy', 'test-chicken', 'Zzqxchicken breast', 'meat only, cooked, roasted', 165, 31, 0, 3.6),
  ('10000000-0000-0000-0000-000000000003', 'usda_sr_legacy', 'test-bread', 'Bread', 'whole-wheat, commercially prepared', 252, 12.5, 42.7, 3.5),
  ('10000000-0000-0000-0000-000000000004', 'usda_sr_legacy', 'test-potato', 'Zzqxpotato', 'mashed, with whole zzqxmilk and more whole zzqxmilk', 100, 2, 15, 4),
  ('10000000-0000-0000-0000-000000000005', 'usda_sr_legacy', 'test-milk', 'Zzqxmilk', 'whole', 61, 3.2, 4.8, 3.3);
insert into public.foods (id, owner_id, source, name, detail, brand, kcal_per_100) values
  ('20000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000b', 'label', 'Zzqx bar', 'chocolate zzqxegg flavor', 'BrandB', 380);

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}', true);

do $$
declare
  user_b constant uuid := '00000000-0000-0000-0000-00000000000b';
  n integer;
  first_name text;
  meal uuid;
begin
  -- A never sees B's personal food
  select count(*) into n from public.foods where owner_id = user_b;
  if n <> 0 then raise exception 'FAIL: A can read B''s personal food'; end if;

  -- A creates a personal food from a label
  insert into public.foods (id, owner_id, source, name, detail, brand, kcal_per_100, serving_label, serving_amount)
  values ('20000000-0000-0000-0000-00000000000a', (select auth.uid()), 'label', 'Zzqx granola', 'honey zzqxalmond', 'Kirkland', 471, '2/3 cup', 55);
  insert into public.food_portions (food_id, label, amount) values ('20000000-0000-0000-0000-00000000000a', '2/3 cup', 55);

  -- A cannot create a food owned by B, or a shared food
  begin
    insert into public.foods (owner_id, source, name, kcal_per_100) values (user_b, 'manual', 'Sneaky', 1);
    raise exception 'FAIL: A created a food owned by B';
  exception when insufficient_privilege then null; end;
  begin
    insert into public.foods (source, source_ref, name, kcal_per_100) values ('usda_sr_legacy', 'test-fake', 'Fake shared', 1);
    raise exception 'FAIL: A created a shared food';
  exception when insufficient_privilege then null; end;

  -- A cannot add a portion to a shared food
  begin
    insert into public.food_portions (food_id, label, amount) values ('10000000-0000-0000-0000-000000000001', '1 fake', 1);
    raise exception 'FAIL: A added a portion to a shared food';
  exception when insufficient_privilege then null; end;

  -- the last word matches as a prefix
  select count(*) into n from public.search_foods('zzqxchicken bre') s where s.id = '10000000-0000-0000-0000-000000000002';
  if n <> 1 then raise exception 'FAIL: prefix search missed chicken breast'; end if;

  -- a label food is found by one word of its detail, with no brand typed, and ranks first
  select s.name into first_name from public.search_foods('zzqxalmond') s limit 1;
  if first_name is distinct from 'Zzqx granola' then raise exception 'FAIL: label food not found by detail: %', first_name; end if;

  -- search returns the label photo path for a label food
  update public.foods set label_photo_path = '00000000-0000-0000-0000-00000000000a/20000000-0000-0000-0000-00000000000a.jpg'
   where id = '20000000-0000-0000-0000-00000000000a';
  select s.label_photo_path into first_name from public.search_foods('zzqxalmond') s limit 1;
  if first_name is distinct from '00000000-0000-0000-0000-00000000000a/20000000-0000-0000-0000-00000000000a.jpg' then
    raise exception 'FAIL: search did not return the label photo path: %', first_name;
  end if;

  -- search never returns another user's food
  select count(*) into n from public.search_foods('zzqxegg');
  if n <> 0 then raise exception 'FAIL: search leaked another user''s food'; end if;

  -- a food whose name is what was searched ranks above one that only mentions it in its detail
  select s.id::text into first_name from public.search_foods('whole zzqxmilk') s limit 1;
  if first_name is distinct from '10000000-0000-0000-0000-000000000005' then raise exception 'FAIL: name match not ranked first'; end if;

  -- a typo still finds the food
  select count(*) into n from public.search_foods('zzqxchiken') s where s.id = '10000000-0000-0000-0000-000000000002';
  if n <> 1 then raise exception 'FAIL: typo search missed chicken breast'; end if;

  -- a food you have logged ranks above other shared matches
  insert into public.meal_logs (meal_type) values ('breakfast') returning id into meal;
  insert into public.meal_items (meal_log_id, food_id, name, amount, basis_unit, kcal, numbers_from)
  values (meal, '10000000-0000-0000-0000-000000000003', 'Bread', 28, 'g', 70.56, 'database');
  select s.id::text into first_name from public.search_foods('whole') s where s.id in
    ('10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000003') limit 1;
  if first_name is distinct from '10000000-0000-0000-0000-000000000003' then raise exception 'FAIL: logged food not ranked first'; end if;

  -- my_foods lists your own food and the food you logged
  select count(*) into n from public.my_foods() m where m.id in
    ('20000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-000000000003');
  if n <> 2 then raise exception 'FAIL: my_foods returned % of the 2 expected', n; end if;

  -- blank and punctuation-only searches return nothing instead of failing
  select count(*) into n from public.search_foods('   ');
  if n <> 0 then raise exception 'FAIL: blank search returned %', n; end if;
  select count(*) into n from public.search_foods('&&& !!');
  if n <> 0 then raise exception 'FAIL: punctuation search returned %', n; end if;

  -- A cannot log an item for B
  begin
    insert into public.meal_items (meal_log_id, user_id, name, amount, basis_unit, kcal, numbers_from)
    values (meal, user_b, 'x', 1, 'g', 1, 'estimate');
    raise exception 'FAIL: A logged an item for B';
  exception when insufficient_privilege then null; end;
end $$;

reset role;
rollback;

select 'FOODS AND MEALS OK' as result;
