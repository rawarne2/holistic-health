-- Checks the equipment filter on search_exercises: a filter narrows a search, a filter alone browses
-- that equipment, and no filter keeps the old behavior. Run after the exercise_equipment_filter migration.
begin;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'rls-a@test.local');

insert into public.exercises (id, owner_id, source, source_ref, name, kind, body_part, equipment, main_muscle, secondary_muscles) values
  ('41000000-0000-0000-0000-000000000001', null, 'exercisedb', 'test-zzqv-barbell-row', 'Zzqv barbell row', 'weight_reps', 'back', 'barbell', 'lats', '{}'),
  ('41000000-0000-0000-0000-000000000002', null, 'exercisedb', 'test-zzqv-dumbbell-row', 'Zzqv dumbbell row', 'weight_reps', 'back', 'dumbbell', 'lats', '{}'),
  ('41000000-0000-0000-0000-000000000003', null, 'exercisedb', 'test-zzqv-cable-row', 'Zzqv cable row', 'weight_reps', 'back', 'cable', 'lats', '{}');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}', true);

do $$
declare
  barbell constant uuid := '41000000-0000-0000-0000-000000000001';
  dumbbell constant uuid := '41000000-0000-0000-0000-000000000002';
  cable constant uuid := '41000000-0000-0000-0000-000000000003';
  n integer;
begin
  -- No filter: all three rows match the search, as before.
  select count(*) into n from public.search_exercises('zzqv row') where id in (barbell, dumbbell, cable);
  if n <> 3 then raise exception 'no filter: expected 3 rows, got %', n; end if;

  -- One kind narrows the search.
  select count(*) into n from public.search_exercises('zzqv row', 25, '{dumbbell}') where id in (barbell, dumbbell, cable);
  if n <> 1 then raise exception 'dumbbell filter: expected 1 row, got %', n; end if;
  if not exists (select 1 from public.search_exercises('zzqv row', 25, '{dumbbell}') where id = dumbbell) then
    raise exception 'dumbbell filter: dumbbell row missing';
  end if;

  -- Several kinds at once.
  select count(*) into n from public.search_exercises('zzqv row', 25, '{barbell,cable}') where id in (barbell, dumbbell, cable);
  if n <> 2 then raise exception 'barbell+cable filter: expected 2 rows, got %', n; end if;

  -- A filter with no words browses that equipment: rows come back, and only that equipment.
  select count(*) into n from public.search_exercises('', 50, '{cable}');
  if n = 0 then raise exception 'browse cable: expected rows'; end if;
  select count(*) into n from public.search_exercises('', 50, '{cable}') r where r.equipment is distinct from 'cable';
  if n <> 0 then raise exception 'browse cable: % rows with other equipment', n; end if;

  -- No words and no filter: nothing, as before.
  select count(*) into n from public.search_exercises('');
  if n <> 0 then raise exception 'empty search: expected 0 rows, got %', n; end if;

  raise notice 'exercise_equipment_filter: all checks passed';
end $$;

select 'exercise_equipment_filter: all checks passed' as result;
rollback;
