-- Checks favorites: own rows only, no one else's private food, a meal that is a fixed copy, and the limits.
-- Run after the favorites migration. Everything is rolled back.
begin;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'rls-a@test.local'),
  ('00000000-0000-0000-0000-00000000000b', 'rls-b@test.local');

insert into public.foods (id, source, source_ref, name, kcal_per_100, protein_g_per_100, carbs_g_per_100, fat_g_per_100) values
  ('10000000-0000-0000-0000-000000000001', 'usda_sr_legacy', 'test-egg', 'Zzqxegg', 143, 12.56, 0.72, 9.51),
  ('10000000-0000-0000-0000-000000000002', 'usda_sr_legacy', 'test-toast', 'Zzqxtoast', 252, 12.5, 42.7, 3.5);
insert into public.foods (id, owner_id, source, name, kcal_per_100) values
  ('10000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 'manual', 'Zzqx soup of A', 50),
  ('10000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000b', 'manual', 'Zzqx soup of B', 50);

-- B's favorites, written as the table owner so the test can try to reach them as A.
insert into public.favorites (id, user_id, food_id, meal_type) values
  ('40000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000b', null, 'lunch'),
  ('40000000-0000-0000-0000-0000000000b2', '00000000-0000-0000-0000-00000000000b', '10000000-0000-0000-0000-00000000000b', null);
insert into public.favorite_items (favorite_id, user_id, position, name, amount, basis_unit, kcal, protein_g, carbs_g, fat_g, numbers_from) values
  ('40000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000b', 0, 'Zzqx of B', 1, 'g', 1, 0, 0, 0, 'estimate');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}', true);

do $$
declare
  user_b constant uuid := '00000000-0000-0000-0000-00000000000b';
  egg constant uuid := '10000000-0000-0000-0000-000000000001';
  soup_a constant uuid := '10000000-0000-0000-0000-00000000000a';
  soup_b constant uuid := '10000000-0000-0000-0000-00000000000b';
  favorite_b constant uuid := '40000000-0000-0000-0000-00000000000b';
  item constant jsonb := '{"food_id":null,"name":"Zzqx","detail":null,"brand":null,"amount":1,"basis_unit":"g","portion_label":null,"kcal":1,"protein_g":0,"carbs_g":0,"fat_g":0,"numbers_from":"estimate"}';
  items constant jsonb := '[
    {"food_id":"10000000-0000-0000-0000-00000000000a","name":"Zzqx soup","detail":"thick","brand":null,"amount":250.5,"basis_unit":"ml","portion_label":"1 bowl","kcal":125.3,"protein_g":3.8,"carbs_g":12.8,"fat_g":1.1,"numbers_from":"label","is_generic":true},
    {"food_id":null,"name":"Zzqx pasta","detail":null,"brand":"B","amount":60,"basis_unit":"g","portion_label":"1 cup cooked","kcal":210,"protein_g":7,"carbs_g":42,"fat_g":1,"numbers_from":"estimate","entered_as":"cooked","cooked_kind":"pasta"}
  ]';
  bad jsonb;
  favorite uuid;
  meal uuid;
  n integer;
  amt numeric;
  label text;
begin
  -- A sees nothing of B's.
  select (select count(*) from public.favorites) + (select count(*) from public.favorite_items) + (select count(*) from public.favorite_foods()) into n;
  if n <> 0 then raise exception 'RLS FAIL: user A sees % rows of others', n; end if;

  -- A favorite food: once, and with the amount last logged, however long ago.
  insert into public.favorites (food_id) values (egg);
  begin
    insert into public.favorites (food_id) values (egg);
    raise exception 'FAIL: one food is a favorite twice';
  exception when unique_violation then null;
  end;
  insert into public.favorites (food_id) values (egg) on conflict (user_id, food_id) do nothing;
  select times_logged, last_amount into n, amt from public.favorite_foods() where id = egg;
  if n is distinct from 0 or amt is not null then raise exception 'FAIL: a food never logged has % logs and amount %', n, amt; end if;
  perform public.save_meal(null, now() - interval '3 hours', 'breakfast', jsonb_build_array(
    item || jsonb_build_object('food_id', egg, 'amount', 50, 'portion_label', '1 x 1 large'),
    item || jsonb_build_object('food_id', egg, 'amount', 100, 'portion_label', '2 x 1 large')));
  select times_logged, last_amount, last_portion_label into n, amt, label from public.favorite_foods() where id = egg;
  if n <> 2 or amt <> 100 or label <> '2 x 1 large' then raise exception 'FAIL: last portion is % / % after % logs', label, amt, n; end if;

  -- Someone else's private food cannot be attached, as a food or in a meal.
  begin
    insert into public.favorites (food_id) values (soup_b);
    raise exception 'RLS FAIL: user A favorited user B''s private food';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.save_favorite_meal('lunch', jsonb_build_array(item || jsonb_build_object('food_id', soup_b)));
    raise exception 'RLS FAIL: user A put user B''s private food in a favorite meal';
  exception when insufficient_privilege then null;
  end;

  -- A favorite meal keeps what save_meal keeps, item for item.
  meal := public.save_meal(null, now() - interval '2 hours', 'dinner', items);
  favorite := public.save_favorite_meal('dinner', items);
  select count(*) into n from (
    (select position, food_id, name, detail, brand, amount, basis_unit, portion_label, kcal, protein_g, carbs_g, fat_g, numbers_from, entered_as, cooked_kind, is_generic
       from public.meal_items where meal_log_id = meal
     except
     select position, food_id, name, detail, brand, amount, basis_unit, portion_label, kcal, protein_g, carbs_g, fat_g, numbers_from, entered_as, cooked_kind, is_generic
       from public.favorite_items where favorite_id = favorite)
  ) as different;
  if n <> 0 then raise exception 'FAIL: % items differ from the logged meal', n; end if;

  -- It is a fixed copy: the logged meal goes, and it stays.
  delete from public.meal_logs where id = meal;
  select count(*) into n from public.favorite_items where favorite_id = favorite;
  if n <> 2 then raise exception 'FAIL: % items left after the logged meal was deleted', n; end if;
  begin
    update public.favorite_items set amount = 1 where favorite_id = favorite;
    raise exception 'FAIL: an item of a favorite was changed';
  exception when insufficient_privilege then null;
  end;
  begin
    update public.favorites set meal_type = 'lunch' where id = favorite;
    raise exception 'FAIL: a favorite was changed besides its name';
  exception when insufficient_privilege then null;
  end;

  -- Its name can be changed and cleared. A food has none.
  update public.favorites set name = 'Zzqx usual' where id = favorite;
  update public.favorites set name = null where id = favorite;
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'FAIL: could not rename'; end if;
  foreach label in array array['', '   ', repeat('x', 61)] loop
    begin
      update public.favorites set name = label where id = favorite;
    exception when check_violation then continue;
    end;
    raise exception 'FAIL: accepted the name "%"', label;
  end loop;
  begin
    update public.favorites set name = 'Zzqx' where food_id = egg;
    raise exception 'FAIL: named a favorite food';
  exception when check_violation then null;
  end;

  -- A food or a meal, never both or neither.
  begin
    insert into public.favorites (food_id, meal_type) values (soup_a, 'lunch');
    raise exception 'FAIL: a favorite is a food and a meal';
  exception when check_violation then null;
  end;
  begin
    insert into public.favorites default values;
    raise exception 'FAIL: a favorite is nothing';
  exception when check_violation then null;
  end;

  -- What save_meal refuses is refused here, and leaves no half-made favorite.
  select count(*) into n from public.favorites;
  foreach bad in array array[
    '[]', '{}', 'null', '"x"',
    jsonb_build_array(item || '{"amount":0}'), jsonb_build_array(item || '{"amount":null}'), jsonb_build_array(item || '{"name":" "}'),
    jsonb_build_array(item || '{"kcal":-1}'), jsonb_build_array(item || '{"protein_g":-1}'), jsonb_build_array(item || '{"fat_g":null}'),
    jsonb_build_array(item || '{"basis_unit":"oz"}'), jsonb_build_array(item || '{"numbers_from":"guess"}'),
    jsonb_build_array(item || '{"entered_as":"cooked"}'), jsonb_build_array(item || '{"cooked_kind":"none"}'),
    jsonb_build_array(item || '{"food_id":"10000000-0000-0000-0000-0000000000ff"}')
  ]::jsonb[] loop
    begin
      perform public.save_favorite_meal('lunch', bad);
    exception when check_violation or not_null_violation or insufficient_privilege or sqlstate '22023' then continue;
    end;
    raise exception 'FAIL: accepted %', bad;
  end loop;
  begin
    perform public.save_favorite_meal('brunch', jsonb_build_array(item));
    raise exception 'FAIL: accepted the meal type brunch';
  exception when check_violation then null;
  end;
  begin
    perform public.save_favorite_meal('lunch', (select jsonb_agg(item) from generate_series(1, 101)));
    raise exception 'FAIL: accepted 101 items';
  exception when sqlstate '22023' then null;
  end;
  if (select count(*) from public.favorites) <> n then raise exception 'FAIL: a refused meal left a favorite behind'; end if;

  -- A cannot change, delete, add to or make favorites of B's.
  update public.favorites set name = 'changed by A' where id = favorite_b;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'RLS FAIL: user A renamed user B''s favorite'; end if;
  delete from public.favorites where id = favorite_b;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'RLS FAIL: user A deleted user B''s favorite'; end if;
  delete from public.favorite_items where favorite_id = favorite_b;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'RLS FAIL: user A deleted user B''s items'; end if;
  begin
    insert into public.favorite_items (favorite_id, position, name, amount, basis_unit, kcal, protein_g, carbs_g, fat_g, numbers_from)
    values (favorite_b, 1, 'Zzqx', 1, 'g', 1, 0, 0, 0, 'estimate');
    raise exception 'RLS FAIL: user A added an item to user B''s favorite';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.favorites (user_id, food_id) values (user_b, egg);
    raise exception 'RLS FAIL: user A made a favorite for user B';
  exception when insufficient_privilege then null;
  end;

  -- When a food is deleted its favorite goes. A favorite meal with it stays, with its numbers.
  insert into public.favorites (food_id) values (soup_a);
  delete from public.foods where id = soup_a;
  select count(*) into n from public.favorites where food_id = soup_a;
  if n <> 0 then raise exception 'FAIL: a favorite outlived its food'; end if;
  select count(*) into n from public.favorite_items where favorite_id = favorite and position = 0 and food_id is null and kcal = 125.3;
  if n <> 1 then raise exception 'FAIL: the meal lost the item whose food was deleted'; end if;

  -- Unmarking a meal takes its items along.
  delete from public.favorites where id = favorite;
  select count(*) into n from public.favorite_items;
  if n <> 0 then raise exception 'FAIL: % items outlived their favorite', n; end if;

  -- 200 at most, also when they come in one statement. B's do not count.
  delete from public.favorites;
  insert into public.favorites (meal_type) select 'snack' from generate_series(1, 200);
  begin
    insert into public.favorites (food_id) values (egg);
    raise exception 'FAIL: 201 favorites';
  exception when sqlstate '22023' then null;
  end;
  delete from public.favorites;
  begin
    insert into public.favorites (meal_type) select 'snack' from generate_series(1, 201);
    raise exception 'FAIL: 201 favorites at once';
  exception when sqlstate '22023' then null;
  end;
end $$;

set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
do $$
declare n integer;
begin
  select (select count(*) from public.favorites) + (select count(*) from public.favorite_items) into n;
  if n <> 0 then raise exception 'RLS FAIL: anon sees % rows', n; end if;
  begin
    perform public.favorite_foods();
    raise exception 'FAIL: anon can call favorite_foods';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.save_favorite_meal('lunch', '[]');
    raise exception 'FAIL: anon can call save_favorite_meal';
  exception when insufficient_privilege then null;
  end;
end $$;

reset role;
do $$
declare n integer;
begin
  select count(*) into n from public.favorites where user_id = '00000000-0000-0000-0000-00000000000b';
  if n <> 2 then raise exception 'user B''s favorites did not survive user A: %', n; end if;
  -- An account takes its favorites with it.
  delete from auth.users where id = '00000000-0000-0000-0000-00000000000b';
  select (select count(*) from public.favorites) + (select count(*) from public.favorite_items) into n;
  if n <> 0 then raise exception '% rows outlived their account', n; end if;
end $$;

rollback;

select 'favorites: all checks passed' as result;
