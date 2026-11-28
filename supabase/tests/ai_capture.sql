-- Checks slice 5: match_foods, captures, and is_generic in save_meal. Run after ai_capture_matching.
begin;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'rls-a@test.local'),
  ('00000000-0000-0000-0000-00000000000b', 'rls-b@test.local');

insert into public.foods (id, owner_id, source, source_ref, name, detail, kcal_per_100, protein_g_per_100, carbs_g_per_100, fat_g_per_100) values
  ('20000000-0000-0000-0000-000000000001', null, 'usda_sr_legacy', 'test-milk-whole', 'Zzqxmilk', 'whole', 61, 3.2, 4.8, 3.3),
  ('20000000-0000-0000-0000-000000000002', null, 'usda_sr_legacy', 'test-milk-2', 'Zzqxmilk', 'reduced fat 2%', 50, 3.3, 4.8, 2.0),
  ('20000000-0000-0000-0000-000000000003', null, 'usda_sr_legacy', 'test-bread', 'Zzqxbread', 'whole wheat toasted', 306, 16, 51, 4.3),
  ('20000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 'manual', null, 'Zzqxmilk', 'my oat', 45, 1, 6.5, 1.5),
  ('20000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000b', 'manual', null, 'Zzqxmilk', 'secret', 10, 1, 1, 0);

insert into public.food_portions (food_id, label, amount, position) values
  ('20000000-0000-0000-0000-000000000001', '1 cup', 244, 0);

-- B's meal, written as the table owner so A can try to link a capture to it.
insert into public.meal_logs (id, user_id, eaten_at, meal_type) values
  ('30000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000b', now(), 'lunch');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}', true);

do $$
declare
  n integer;
  top uuid;
  s numeric;
  p jsonb;
  cap uuid;
  meal uuid;
  generic boolean;
begin
  -- the most specific food ranks first for a specific term
  select m.id into top from public.match_foods('[{"search_terms":["zzqxmilk whole"]}]') m where m.rank = 1;
  if top is distinct from '20000000-0000-0000-0000-000000000001' then
    raise exception 'FAIL: whole milk should rank first, got %', top;
  end if;

  -- your own food is boosted: for a plain term, A's own Zzqxmilk ranks first
  select m.id into top from public.match_foods('[{"search_terms":["zzqxmilk"]}]') m where m.rank = 1;
  if top is distinct from '20000000-0000-0000-0000-00000000000a' then
    raise exception 'FAIL: own food should rank first, got %', top;
  end if;

  -- another user's food is never offered
  select count(*) into n from public.match_foods('[{"search_terms":["zzqxmilk secret"]}]') m
   where m.id = '20000000-0000-0000-0000-00000000000b';
  if n <> 0 then raise exception 'FAIL: B''s food was offered to A'; end if;

  -- a later term scores 0.05 lower per position: 0.5 + 0.3 + 0.2 * 1/4 - 0.05
  select m.score into s from public.match_foods('[{"search_terms":["zzqxnothing","zzqxbread"]}]') m
   where m.id = '20000000-0000-0000-0000-000000000003';
  if s is distinct from 0.8 then raise exception 'FAIL: expected bread score 0.8, got %', s; end if;

  -- named portions come with each candidate
  select m.portions into p from public.match_foods('[{"search_terms":["zzqxmilk whole"]}]') m
   where m.id = '20000000-0000-0000-0000-000000000001';
  if p is distinct from '[{"label":"1 cup","amount":244}]'::jsonb then
    raise exception 'FAIL: portions were %', p;
  end if;

  -- each item has its own index, and per_item caps the candidates
  select count(distinct m.item_index) into n
    from public.match_foods('[{"search_terms":["zzqxmilk"]},{"search_terms":["zzqxbread"]}]', 1) m;
  if n <> 2 then raise exception 'FAIL: expected 2 items, got %', n; end if;
  select count(*) into n from public.match_foods('[{"search_terms":["zzqxmilk"]}]', 1) m;
  if n <> 1 then raise exception 'FAIL: per_item 1 returned % rows', n; end if;

  -- anything that is not a list of items gives nothing
  select count(*) into n from public.match_foods('{"search_terms":["zzqxmilk"]}');
  if n <> 0 then raise exception 'FAIL: a non-array returned % rows', n; end if;

  -- A stores a capture and links it to A's own meal; is_generic is stored
  insert into public.captures (input_text, model, draft) values ('zzqx a glass of milk', 'test-model', '{"kind":"meal"}')
  returning id into cap;
  meal := public.save_meal(null, now() - interval '1 hour', 'snack', '[
    {"food_id":"20000000-0000-0000-0000-000000000001","name":"Milk","detail":null,"brand":null,"amount":244,"basis_unit":"g","portion_label":"1 x 1 cup","kcal":148.8,"protein_g":7.8,"carbs_g":11.7,"fat_g":8,"numbers_from":"database","is_generic":true}
  ]'::jsonb);
  update public.captures set meal_log_id = meal, saved = '[]', saved_at = now() where id = cap;
  select count(*) into n from public.captures where id = cap and meal_log_id = meal;
  if n <> 1 then raise exception 'FAIL: capture was not linked to its meal'; end if;
  select mi.is_generic into generic from public.meal_items mi where mi.meal_log_id = meal;
  if generic is distinct from true then raise exception 'FAIL: is_generic was not stored'; end if;

  -- an item without is_generic is not generic
  meal := public.save_meal(null, now() - interval '1 hour', 'snack', '[
    {"food_id":"20000000-0000-0000-0000-000000000001","name":"Milk","detail":null,"brand":null,"amount":244,"basis_unit":"g","portion_label":"1 x 1 cup","kcal":148.8,"protein_g":7.8,"carbs_g":11.7,"fat_g":8,"numbers_from":"database"}
  ]'::jsonb);
  select mi.is_generic into generic from public.meal_items mi where mi.meal_log_id = meal;
  if generic is distinct from false then raise exception 'FAIL: is_generic should default to false'; end if;

  -- A cannot link a capture to B's meal
  begin
    update public.captures set meal_log_id = '30000000-0000-0000-0000-00000000000b' where id = cap;
    raise exception 'FAIL: A linked a capture to B''s meal';
  exception when insufficient_privilege then
    null; -- row-level security refused it, as it should
  end;
end $$;

-- B can neither see nor change A's capture
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000b","role":"authenticated"}', true);

do $$
declare
  n integer;
begin
  select count(*) into n from public.captures where input_text = 'zzqx a glass of milk';
  if n <> 0 then raise exception 'FAIL: B can see A''s capture'; end if;
  update public.captures set saved = '[]' where input_text = 'zzqx a glass of milk';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FAIL: B changed A''s capture'; end if;
end $$;

select 'ai_capture: all checks passed' as result;
rollback;
