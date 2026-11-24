-- Checks slice 4's columns, barcode rules and functions. Run after the barcode-and-cooked migration is applied.
begin;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'rls-a@test.local'),
  ('00000000-0000-0000-0000-00000000000b', 'rls-b@test.local');

-- B's own food with a barcode, written as the table owner.
insert into public.foods (id, owner_id, source, name, barcode, kcal_per_100) values
  ('20000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000b', 'label', 'Zzqx secret', '4006381333931', 100);

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}', true);

do $$
declare
  user_a constant uuid := '00000000-0000-0000-0000-00000000000a';
  penne constant uuid := '20000000-0000-0000-0000-00000000000a';
  meal uuid;
  n integer;
  kind text;
  entered text;
begin
  -- A cannot write a shared Open Food Facts food (row-level security)
  begin
    insert into public.foods (source, source_ref, name, kcal_per_100) values ('open_food_facts', '0036000291452', 'Zzqx fake', 1);
    raise exception 'FAIL: A wrote a shared food';
  exception when insufficient_privilege then null;
  end;

  -- A cannot own a food that claims to come from Open Food Facts (table check)
  begin
    insert into public.foods (owner_id, source, name, kcal_per_100) values (user_a, 'open_food_facts', 'Zzqx fake', 1);
    raise exception 'FAIL: A owns an Open Food Facts food';
  exception when check_violation then null;
  end;

  -- Barcodes must be normalized: 8 or 13 digits
  begin
    insert into public.foods (owner_id, source, name, barcode, kcal_per_100) values (user_a, 'label', 'Zzqx bad code', '123', 1);
    raise exception 'FAIL: saved a 3-digit barcode';
  exception when check_violation then null;
  end;

  -- Only known cooked kinds
  begin
    insert into public.foods (owner_id, source, name, cooked_kind, kcal_per_100) values (user_a, 'label', 'Zzqx odd', 'spaghetti', 1);
    raise exception 'FAIL: saved an unknown cooked kind';
  exception when check_violation then null;
  end;

  -- A's own pasta with a barcode and a kind
  insert into public.foods (id, owner_id, source, name, barcode, cooked_kind, kcal_per_100, protein_g_per_100, carbs_g_per_100, fat_g_per_100)
  values (penne, user_a, 'label', 'Zzqxpenne', '0036000291452', 'pasta', 357, 12.5, 71.4, 1.8);

  -- A cannot see B's barcode
  select count(*) into n from public.foods where barcode = '4006381333931';
  if n <> 0 then raise exception 'FAIL: A can see B''s barcode'; end if;

  -- save_meal stores entered_as and cooked_kind; items without them are as sold
  meal := public.save_meal(null, now() - interval '1 hour', 'dinner', '[
    {"food_id":"20000000-0000-0000-0000-00000000000a","name":"Zzqxpenne","detail":null,"brand":null,"amount":62.2,"basis_unit":"g","portion_label":"1 cup cooked (62 g dry)","kcal":222.1,"protein_g":7.8,"carbs_g":44.4,"fat_g":1.1,"numbers_from":"label","entered_as":"cooked","cooked_kind":"pasta"},
    {"food_id":null,"name":"Zzqxsalad","detail":null,"brand":null,"amount":50,"basis_unit":"g","portion_label":"50 g","kcal":10,"protein_g":1,"carbs_g":2,"fat_g":0,"numbers_from":"estimate"}
  ]'::jsonb);
  select entered_as, cooked_kind into entered, kind from public.meal_items where meal_log_id = meal and position = 0;
  if entered <> 'cooked' or kind is distinct from 'pasta' then raise exception 'FAIL: cooked item stored as % / %', entered, kind; end if;
  select entered_as, cooked_kind into entered, kind from public.meal_items where meal_log_id = meal and position = 1;
  if entered <> 'as_sold' or kind is not null then raise exception 'FAIL: plain item stored as % / %', entered, kind; end if;

  -- Cooked needs a kind
  begin
    perform public.save_meal(null, now(), 'snack', '[
      {"food_id":null,"name":"Zzqx","detail":null,"brand":null,"amount":1,"basis_unit":"g","portion_label":null,"kcal":1,"protein_g":0,"carbs_g":0,"fat_g":0,"numbers_from":"estimate","entered_as":"cooked"}
    ]'::jsonb);
    raise exception 'FAIL: saved a cooked item with no kind';
  exception when check_violation then null;
  end;

  -- recent_foods and search_foods return the kind; recent_foods returns how it was last entered
  select r.cooked_kind, r.last_entered_as into kind, entered from public.recent_foods() r where r.id = penne;
  if kind is distinct from 'pasta' or entered is distinct from 'cooked' then
    raise exception 'FAIL: recent_foods returned % / %', kind, entered;
  end if;
  select s.cooked_kind into kind from public.search_foods('zzqxpenne') s where s.id = penne;
  if kind is distinct from 'pasta' then raise exception 'FAIL: search_foods returned %', kind; end if;

  raise notice 'PASS: barcode_and_cooked';
end $$;

rollback;
