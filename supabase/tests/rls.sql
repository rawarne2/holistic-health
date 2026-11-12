-- Proves row-level security: user A cannot read or change user B's rows.
-- Everything happens inside a transaction that is rolled back, so no test data stays behind.
begin;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'rls-a@test.local'),
  ('00000000-0000-0000-0000-00000000000b', 'rls-b@test.local');

set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}',
  true
);

do $$
declare
  user_b constant uuid := '00000000-0000-0000-0000-00000000000b';
  n integer;
begin
  select count(*) into n from public.profiles;
  if n <> 1 then
    raise exception 'RLS FAIL: user A sees % profile rows, expected 1', n;
  end if;

  select count(*) into n from public.profiles where id = user_b;
  if n <> 0 then
    raise exception 'RLS FAIL: user A can read user B''s profile';
  end if;

  update public.profiles set display_name = 'changed by A' where id = user_b;
  get diagnostics n = row_count;
  if n <> 0 then
    raise exception 'RLS FAIL: user A updated user B''s profile';
  end if;

  begin
    insert into public.ai_usage (user_id, route, model, input_tokens, output_tokens)
    values (user_b, 'capture', 'test-model', 1, 1);
    raise exception 'RLS FAIL: user A inserted a usage row for user B';
  exception
    when insufficient_privilege then null; -- expected: the policy rejected the insert
  end;

  insert into public.ai_usage (route, model, input_tokens, output_tokens)
  values ('capture', 'test-model', 1, 1);

  select count(*) into n from public.ai_usage;
  if n <> 1 then
    raise exception 'RLS FAIL: user A sees % usage rows, expected 1', n;
  end if;
end $$;

reset role;
rollback;

select 'RLS OK' as result;
