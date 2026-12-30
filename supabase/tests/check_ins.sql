-- Checks check_ins: own rows only, one a day, never twice about the same part of a day, and answers only to what
-- was asked. Run after the check_ins migration. Everything is rolled back.
begin;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'rls-a@test.local'),
  ('00000000-0000-0000-0000-00000000000b', 'rls-b@test.local');
insert into public.check_ins (user_id, asked_on, day, asks_food, asks_training) values
  ('00000000-0000-0000-0000-00000000000b', '2026-12-30', '2026-12-29', true, true);

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}', true);

do $$
declare
  user_b constant uuid := '00000000-0000-0000-0000-00000000000b';
  n integer;
  bad record;
begin
  select count(*) into n from public.check_ins;
  if n <> 0 then raise exception 'RLS FAIL: user A sees % check-ins of others', n; end if;

  insert into public.check_ins (asked_on, day, asks_food, asks_training) values ('2026-12-29', '2026-12-29', true, false);
  -- The next morning may ask about that day's training, not its food again.
  insert into public.check_ins (asked_on, day, asks_food, asks_training) values ('2026-12-30', '2026-12-29', false, true);
  update public.check_ins set training_answer = 'still_planned' where asked_on = '2026-12-30';
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'the answer was not saved'; end if;

  begin
    insert into public.check_ins (asked_on, day, asks_food, asks_training) values ('2026-12-30', '2026-12-30', true, false);
    raise exception 'two check-ins on one day';
  exception when unique_violation then null;
  end;
  delete from public.check_ins where asked_on = '2026-12-30';
  begin
    insert into public.check_ins (asked_on, day, asks_food, asks_training) values ('2026-12-30', '2026-12-29', true, true);
    raise exception 'food was asked about twice';
  exception when unique_violation then null;
  end;

  for bad in
    select * from (values
      ('asks nothing',             date '2026-12-28', date '2026-12-28', false, false, null,             null),
      ('about two days before',    date '2026-12-28', date '2026-12-26', true,  false, null,             null),
      ('about a day to come',      date '2026-12-28', date '2026-12-29', false, true,  null,             null),
      ('an answer not asked for',  date '2026-12-28', date '2026-12-28', true,  false, null,             'still_planned'),
      ('an unknown answer',        date '2026-12-28', date '2026-12-28', true,  false, 'skipped it',     null)
    ) as t(label, asked_on, day, food, training, food_answer, training_answer)
  loop
    begin
      insert into public.check_ins (asked_on, day, asks_food, asks_training, food_answer, training_answer)
      values (bad.asked_on, bad.day, bad.food, bad.training, bad.food_answer, bad.training_answer);
    exception when check_violation then continue;
    end;
    raise exception 'accepted: %', bad.label;
  end loop;

  update public.check_ins set dismissed_at = now() where user_id = user_b;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'RLS FAIL: user A changed user B''s check-in'; end if;
  begin
    insert into public.check_ins (user_id, asked_on, day, asks_food, asks_training) values (user_b, '2026-12-20', '2026-12-20', true, false);
    raise exception 'RLS FAIL: user A wrote as user B';
  exception when insufficient_privilege then null;
  end;
end $$;

set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
do $$
declare n integer;
begin
  begin
    select count(*) into n from public.check_ins;
    if n <> 0 then raise exception 'RLS FAIL: anon sees % check-ins', n; end if;
  exception when insufficient_privilege then null;
  end;
end $$;

rollback;

select 'check_ins: all checks passed' as result;
