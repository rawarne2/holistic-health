-- Checks that ai_usage only ever grows: a signed-in user adds and reads their own rows, and cannot change or remove
-- one, or write one that counts backwards. The daily AI budget counts these rows. Run after the migration.
-- Everything is rolled back.
begin;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'rls-a@test.local'),
  ('00000000-0000-0000-0000-00000000000b', 'rls-b@test.local');
insert into public.ai_usage (user_id, route, model, input_tokens, output_tokens)
values ('00000000-0000-0000-0000-00000000000b', 'capture', 'test-model', 1, 1);

-- Refused by the grants themselves, so a policy added by mistake would not open them.
do $$
declare
  role_name text;
  privilege text;
begin
  foreach role_name in array array['anon', 'authenticated'] loop
    foreach privilege in array array['UPDATE', 'DELETE', 'TRUNCATE'] loop
      if has_table_privilege(role_name, 'public.ai_usage', privilege) then
        raise exception '% may % ai_usage', role_name, privilege;
      end if;
    end loop;
  end loop;
end $$;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}', true);

do $$
declare
  n integer;
  bad record;
begin
  -- What the API writes, as the user.
  insert into public.ai_usage (route, model, input_tokens, output_tokens, cache_read_tokens, cost_usd)
  values ('capture', 'test-model', 100, 20, 0, 0.001), ('rerank', 'unpriced-model', 0, 0, 0, null);
  select count(*) into n from public.ai_usage;
  if n <> 2 then raise exception 'user A sees % usage rows, expected 2', n; end if;

  begin
    update public.ai_usage set created_at = now() - interval '2 days';
    raise exception 'a user changed their usage';
  exception when insufficient_privilege then null;
  end;
  begin
    delete from public.ai_usage;
    raise exception 'a user deleted their usage';
  exception when insufficient_privilege then null;
  end;

  for bad in
    select * from (values
      ('input tokens',  -1,  0,  0,  0.0),
      ('output tokens',  0, -1,  0,  0.0),
      ('cached tokens',  0,  0, -1,  0.0),
      ('cost',           0,  0,  0, -0.5)
    ) as t(label, input, output, cached, cost)
  loop
    begin
      insert into public.ai_usage (route, model, input_tokens, output_tokens, cache_read_tokens, cost_usd)
      values ('capture', 'test-model', bad.input, bad.output, bad.cached, bad.cost);
    exception when check_violation then continue;
    end;
    raise exception 'accepted negative %', bad.label;
  end loop;
end $$;

reset role;
rollback;

select 'ai_usage: all checks passed' as result;
