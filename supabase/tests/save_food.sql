-- Checks save_food (a food with its portion and nutrients, all or nothing, and only your own), and what deleting a food
-- does to all that points at it. Run after the save_food migration. Everything is rolled back.
begin;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'rls-a@test.local'),
  ('00000000-0000-0000-0000-00000000000b', 'rls-b@test.local');
insert into public.foods (id, source, source_ref, name, kcal_per_100) values
  ('10000000-0000-0000-0000-000000000001', 'usda_sr_legacy', 'test-egg', 'Zzqxegg', 143);
insert into public.foods (id, owner_id, source, name, kcal_per_100) values
  ('20000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000b', 'manual', 'Zzqx bar', 380);

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}', true);

do $$
declare
  user_a constant uuid := '00000000-0000-0000-0000-00000000000a';
  egg constant uuid := '10000000-0000-0000-0000-000000000001';
  theirs constant uuid := '20000000-0000-0000-0000-00000000000b';
  oats constant jsonb := '{"source": "label", "barcode": "0012345678905", "name": "Zzqx oats", "detail": "rolled", "brand": "Mill",
    "basis_unit": "g", "kcal_per_100": 380, "protein_g_per_100": 13, "carbs_g_per_100": 67, "fat_g_per_100": 7, "fiber_g_per_100": 10,
    "sugar_g_per_100": null, "sat_fat_g_per_100": 1.2, "sodium_mg_per_100": 5, "serving_label": "1/2 cup", "serving_amount": 40, "cooked_kind": "oats"}';
  -- What an edit sends, and what it must not be able to change.
  edited constant jsonb := '{"name": "Zzqx oats", "detail": null, "brand": "Mill", "basis_unit": "g", "kcal_per_100": 375,
    "protein_g_per_100": 13, "carbs_g_per_100": 67, "fat_g_per_100": 7, "fiber_g_per_100": null, "serving_label": "1 scoop", "serving_amount": 45,
    "cooked_kind": "none", "source": "manual", "barcode": null, "label_photo_path": null, "id": "10000000-0000-0000-0000-000000000001",
    "owner_id": "00000000-0000-0000-0000-00000000000b"}';
  bad jsonb;
  food uuid;
  meal uuid;
  favorite uuid;
  item public.meal_items;
  row public.foods;
  n integer;
  iron numeric;
begin
  -- A new food comes with its portion and its nutrients, and belongs to whoever saves it.
  food := public.save_food(null, oats || '{"owner_id": "00000000-0000-0000-0000-00000000000b"}', '{"iron_mg": 4}');
  select * into row from public.foods where id = food;
  if row.owner_id is distinct from user_a or row.source <> 'label' or row.barcode <> '0012345678905' or row.fiber_g_per_100 <> 10
     or row.sugar_g_per_100 is not null or row.cooked_kind <> 'oats' then
    raise exception 'FAIL: the new food is %', row;
  end if;
  select count(*) into n from public.food_portions where food_id = food and label = '1/2 cup' and amount = 40;
  if n <> 1 then raise exception 'FAIL: the new food has % portions', n; end if;
  select (per_100 ->> 'iron_mg')::numeric into iron from public.food_nutrients where food_id = food;
  if iron is distinct from 4 then raise exception 'FAIL: the new food has % mg iron', iron; end if;

  -- When any part cannot be saved, nothing is, so trying again never makes a second one.
  select count(*) into n from public.foods where owner_id = user_a;
  foreach bad in array array['{"serving_label": null}', '{"serving_label": " "}', '{"serving_amount": 0}', '{"kcal_per_100": -1}',
    '{"name": "x"}', '{"source": "usda_sr_legacy"}']::jsonb[] loop
    begin
      perform public.save_food(null, oats || bad, '{}');
      raise exception 'FAIL: a food with % was saved', bad;
    exception when check_violation or not_null_violation then null; end;
  end loop;
  begin
    perform public.save_food(null, oats, '{"iron": 4}');
    raise exception 'FAIL: a food was saved with a nutrient that has no unit';
  exception when check_violation then null; end;
  if (select count(*) from public.foods where owner_id = user_a) <> n then raise exception 'FAIL: a failed save left a food behind'; end if;

  -- Log it, mark it, and put it in a favorite meal.
  update public.foods set label_photo_path = 'a/oats.jpg' where id = food;
  insert into public.food_portions (food_id, label, amount, position) values (food, '1 bag', 500, 1);
  meal := public.save_meal(null, now(), 'lunch', jsonb_build_array(jsonb_build_object('food_id', food, 'name', 'Zzqx oats', 'amount', 40,
    'basis_unit', 'g', 'portion_label', '1/2 cup', 'kcal', 152, 'protein_g', 5.2, 'carbs_g', 26.8, 'fat_g', 2.8, 'numbers_from', 'label')));
  insert into public.favorites (food_id) values (food);
  favorite := public.save_favorite_meal('lunch', (select jsonb_agg(to_jsonb(i)) from public.meal_items i where i.meal_log_id = meal));

  -- An edit replaces what the form holds and nothing else.
  if public.save_food(food, edited, '{"zinc_mg": 2}') <> food then raise exception 'FAIL: an edit gave another food'; end if;
  select * into row from public.foods where id = food;
  if row.kcal_per_100 <> 375 or row.detail is not null or row.fiber_g_per_100 is not null or row.serving_amount <> 45 or row.cooked_kind <> 'none' then
    raise exception 'FAIL: the edited food is %', row;
  end if;
  if row.owner_id <> user_a or row.source <> 'label' or row.barcode is distinct from '0012345678905' or row.label_photo_path is distinct from 'a/oats.jpg' then
    raise exception 'FAIL: an edit changed what it should keep: %', row;
  end if;
  if (select array_agg(label || ' ' || amount order by position) from public.food_portions where food_id = food)
     is distinct from array['1 scoop 45.00', '1 bag 500.00'] then
    raise exception 'FAIL: the portions after an edit are not the new serving and the other one';
  end if;
  if (select per_100 from public.food_nutrients where food_id = food) is distinct from '{"zinc_mg": 2}'::jsonb then
    raise exception 'FAIL: an edit did not replace the nutrients';
  end if;
  select * into item from public.meal_items where meal_log_id = meal;
  if item.food_id is distinct from food or item.kcal <> 152 or item.portion_label <> '1/2 cup' then raise exception 'FAIL: an edit changed a logged meal'; end if;

  -- A failed edit changes nothing.
  begin
    perform public.save_food(food, edited || '{"kcal_per_100": 1, "serving_label": null}', '{}');
    raise exception 'FAIL: an edit without a serving was saved';
  exception when not_null_violation then null; end;
  if (select kcal_per_100 from public.foods where id = food) <> 375 then raise exception 'FAIL: a failed edit was half saved'; end if;

  -- No nutrients known: the row goes. A food that never got its portion gets it.
  delete from public.food_portions where food_id = food;
  perform public.save_food(food, edited, '{}');
  select count(*) into n from public.food_nutrients where food_id = food;
  if n <> 0 then raise exception 'FAIL: emptied nutrients are still there'; end if;
  select count(*) into n from public.food_portions where food_id = food;
  if n <> 1 then raise exception 'FAIL: a food without its portion has % after an edit', n; end if;

  -- Shared foods, those of someone else, and those that are gone cannot be edited, or deleted.
  foreach food in array array[egg, theirs, gen_random_uuid()] loop
    begin
      perform public.save_food(food, edited, '{"zinc_mg": 2}');
      raise exception 'RLS FAIL: A edited %', food;
    exception when no_data_found then null; end;
  end loop;
  delete from public.foods where id in (egg, theirs);
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'RLS FAIL: A deleted a food that is not theirs'; end if;

  -- Deleting your own takes what belongs to it, and leaves the copies.
  food := item.food_id;
  delete from public.foods where id = food;
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'FAIL: A could not delete their own food'; end if;
  select * into item from public.meal_items where meal_log_id = meal;
  if item.food_id is not null or item.kcal <> 152 or item.name <> 'Zzqx oats' then raise exception 'FAIL: the logged item is now %', item; end if;
  select count(*) into n from public.favorite_items where favorite_id = favorite and food_id is null and kcal = 152;
  if n <> 1 then raise exception 'FAIL: the favorite meal lost its item'; end if;
  select (select count(*) from public.favorites where food_id = food) + (select count(*) from public.food_portions where food_id = food)
       + (select count(*) from public.food_nutrients where food_id = food) into n;
  if n <> 0 then raise exception 'FAIL: % rows outlived their food', n; end if;
end $$;

set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
do $$
begin
  perform public.save_food(null, '{}', '{}');
  raise exception 'RLS FAIL: anon can save a food';
exception when insufficient_privilege then null;
end $$;

reset role;
do $$
begin
  if (select count(*) from public.foods where (id = '10000000-0000-0000-0000-000000000001' and kcal_per_100 = 143 and name = 'Zzqxegg')
       or (id = '20000000-0000-0000-0000-00000000000b' and kcal_per_100 = 380 and name = 'Zzqx bar')) <> 2 then
    raise exception 'RLS FAIL: a food that is not A''s changed';
  end if;
end $$;

rollback;

select 'save_food: all checks passed' as result;
