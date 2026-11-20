-- Checks slice 3's meal saving and Recents. Run after the save-meal migration is applied.
begin;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'rls-a@test.local'),
  ('00000000-0000-0000-0000-00000000000b', 'rls-b@test.local');

insert into public.foods (id, source, source_ref, name, kcal_per_100, protein_g_per_100, carbs_g_per_100, fat_g_per_100) values
  ('10000000-0000-0000-0000-000000000001', 'usda_sr_legacy', 'test-egg', 'Zzqxegg', 143, 12.56, 0.72, 9.51),
  ('10000000-0000-0000-0000-000000000002', 'usda_sr_legacy', 'test-toast', 'Zzqxtoast', 252, 12.5, 42.7, 3.5);

-- B's meal, written as the table owner so the test can try to edit it as A.
insert into public.meal_logs (id, user_id, eaten_at, meal_type) values
  ('30000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000b', now(), 'lunch');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}', true);

do $$
declare
  meal uuid;
  same uuid;
  n integer;
  kind text;
  last_label text;
  last_amt numeric;
begin
  -- A creates a meal with two items
  meal := public.save_meal(null, now() - interval '3 hours', 'breakfast', '[
    {"food_id":"10000000-0000-0000-0000-000000000001","name":"Zzqxegg","detail":null,"brand":null,"amount":100,"basis_unit":"g","portion_label":"2 x 1 large","kcal":143,"protein_g":12.6,"carbs_g":0.7,"fat_g":9.5,"numbers_from":"database"},
    {"food_id":"10000000-0000-0000-0000-000000000002","name":"Zzqxtoast","detail":null,"brand":null,"amount":30,"basis_unit":"g","portion_label":"1 x 1 slice","kcal":75.6,"protein_g":3.8,"carbs_g":12.8,"fat_g":1.1,"numbers_from":"database"}
  ]'::jsonb);
  select count(*) into n from public.meal_items where meal_log_id = meal;
  if n <> 2 then raise exception 'FAIL: expected 2 items, got %', n; end if;

  -- recent_foods returns the portion last logged
  select r.last_portion_label, r.last_amount into last_label, last_amt
    from public.recent_foods() r where r.id = '10000000-0000-0000-0000-000000000001';
  if last_label is distinct from '2 x 1 large' or last_amt <> 100 then
    raise exception 'FAIL: recent_foods last portion is % / %', last_label, last_amt;
  end if;

  -- A edits the meal: one item, new time and label; the id stays the same
  same := public.save_meal(meal, now() - interval '2 hours', 'snack', '[
    {"food_id":"10000000-0000-0000-0000-000000000002","name":"Zzqxtoast","detail":null,"brand":null,"amount":60,"basis_unit":"g","portion_label":"2 x 1 slice","kcal":151.2,"protein_g":7.5,"carbs_g":25.6,"fat_g":2.1,"numbers_from":"database"}
  ]'::jsonb);
  if same <> meal then raise exception 'FAIL: editing returned a different meal id'; end if;
  select count(*) into n from public.meal_items where meal_log_id = meal;
  if n <> 1 then raise exception 'FAIL: edit left % items', n; end if;
  select meal_type into kind from public.meal_logs where id = meal;
  if kind <> 'snack' then raise exception 'FAIL: meal type not updated'; end if;

  -- A cannot edit B's meal (a valid item, so only row-level security can stop it)
  begin
    perform public.save_meal('30000000-0000-0000-0000-00000000000b', now(), 'dinner', '[
      {"food_id":null,"name":"Zzqx","detail":null,"brand":null,"amount":1,"basis_unit":"g","portion_label":null,"kcal":1,"protein_g":0,"carbs_g":0,"fat_g":0,"numbers_from":"estimate"}
    ]'::jsonb);
    raise exception 'FAIL: A edited B''s meal';
  exception when no_data_found then null;
  end;

  -- A meal needs at least one item
  begin
    perform public.save_meal(null, now(), 'lunch', '[]'::jsonb);
    raise exception 'FAIL: saved an empty meal';
  exception when others then
    if sqlerrm like 'FAIL:%' then raise; end if;
  end;

  -- Time eaten cannot be in the future (one minute of clock skew allowed)
  begin
    perform public.save_meal(null, now() + interval '1 hour', 'lunch', '[
      {"food_id":null,"name":"Zzqx","detail":null,"brand":null,"amount":1,"basis_unit":"g","portion_label":null,"kcal":1,"protein_g":0,"carbs_g":0,"fat_g":0,"numbers_from":"estimate"}
    ]'::jsonb);
    raise exception 'FAIL: saved a meal in the future';
  exception when others then
    if sqlerrm like 'FAIL:%' then raise; end if;
  end;

  raise notice 'PASS: save_meal and recent_foods';
end $$;

rollback;
