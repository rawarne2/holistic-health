-- Checks that meal items only join your own meals and visible foods, and reject bad numbers.
-- Run after the meal-items-hardening migration is applied.
begin;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'rls-a@test.local'),
  ('00000000-0000-0000-0000-00000000000b', 'rls-b@test.local');

insert into public.foods (id, source, source_ref, name, kcal_per_100, protein_g_per_100, carbs_g_per_100, fat_g_per_100) values
  ('10000000-0000-0000-0000-000000000001', 'usda_sr_legacy', 'test-egg', 'Zzqxegg', 143, 12.56, 0.72, 9.51);
insert into public.foods (id, owner_id, source, name, kcal_per_100) values
  ('20000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000b', 'label', 'Zzqx bar', 380);

-- A meal for each user, written as the table owner.
insert into public.meal_logs (id, user_id, eaten_at, meal_type) values
  ('30000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', now(), 'lunch'),
  ('30000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000b', now(), 'lunch');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}', true);

do $$
declare
  meal_a constant uuid := '30000000-0000-0000-0000-00000000000a';
  meal_b constant uuid := '30000000-0000-0000-0000-00000000000b';
  meal uuid;
  n integer;
begin
  -- A cannot add an item to B's meal
  begin
    insert into public.meal_items (meal_log_id, name, amount, basis_unit, kcal, numbers_from)
    values (meal_b, 'Zzqx sneaky', 1, 'g', 1, 'estimate');
    raise exception 'FAIL: A added an item to B''s meal';
  exception when insufficient_privilege then null; end;

  -- A cannot point an item at B's private food, even in A's own meal
  begin
    insert into public.meal_items (meal_log_id, food_id, name, amount, basis_unit, kcal, numbers_from)
    values (meal_a, '20000000-0000-0000-0000-00000000000b', 'Zzqx bar', 1, 'g', 1, 'label');
    raise exception 'FAIL: A referenced B''s private food';
  exception when insufficient_privilege then null; end;

  -- negative protein is rejected
  begin
    insert into public.meal_items (meal_log_id, name, amount, basis_unit, kcal, protein_g, numbers_from)
    values (meal_a, 'Zzqx negative', 1, 'g', 1, -1, 'estimate');
    raise exception 'FAIL: saved negative protein';
  exception when check_violation then null; end;

  -- a blank name is rejected
  begin
    insert into public.meal_items (meal_log_id, name, amount, basis_unit, kcal, numbers_from)
    values (meal_a, '   ', 1, 'g', 1, 'estimate');
    raise exception 'FAIL: saved a blank name';
  exception when check_violation then null; end;

  -- A can still add items to A's own meal, with a shared food or no food
  insert into public.meal_items (meal_log_id, food_id, name, amount, basis_unit, kcal, protein_g, numbers_from)
  values (meal_a, '10000000-0000-0000-0000-000000000001', 'Zzqxegg', 50, 'g', 71.5, 6.3, 'database'),
         (meal_a, null, 'Zzqx guess', 100, 'g', 200, 5, 'estimate');
  select count(*) into n from public.meal_items where meal_log_id = meal_a;
  if n <> 2 then raise exception 'FAIL: expected 2 items in A''s meal, got %', n; end if;

  -- and through save_meal
  meal := public.save_meal(null, now() - interval '1 hour', 'snack', '[
    {"food_id":"10000000-0000-0000-0000-000000000001","name":"Zzqxegg","detail":null,"brand":null,"amount":100,"basis_unit":"g","portion_label":"2 x 1 large","kcal":143,"protein_g":12.6,"carbs_g":0.7,"fat_g":9.5,"numbers_from":"database"}
  ]'::jsonb);
  select count(*) into n from public.meal_items where meal_log_id = meal;
  if n <> 1 then raise exception 'FAIL: save_meal saved % items', n; end if;

  raise notice 'PASS: meal items hardening';
end $$;

rollback;
