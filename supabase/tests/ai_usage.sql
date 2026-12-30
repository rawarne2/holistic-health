-- Checks that ai_usage only ever grows: a signed-in user adds and reads their own rows, and cannot change or remove
-- one, or write one that counts backwards. Then the daily AI budget: a call is counted before it is made, refused at the
-- limit, and its tokens are filled in once. Run after the migration. Everything is rolled back.
begin;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'rls-a@test.local'),
  ('00000000-0000-0000-0000-00000000000b', 'rls-b@test.local');
-- One of user B's calls, still without its tokens.
insert into public.ai_usage (user_id, route, model, input_tokens, output_tokens)
values ('00000000-0000-0000-0000-00000000000b', 'capture', 'test-model', 0, 0);
select set_config('test.b_call', (select max(id)::text from public.ai_usage), true);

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
  call_id bigint;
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

  -- The budget. Two calls count already (above). A coach call never does, and neither does one from over a day ago.
  insert into public.ai_usage (route, model, input_tokens, output_tokens, created_at)
  values ('coach', 'local', 9, 9, now()), ('coach_safety', 'local', 9, 9, now()), ('capture', 'test-model', 9, 9, now() - interval '25 hours');
  if public.reserve_ai_call('capture', 'test-model', 2) is not null then raise exception 'a call was allowed at the limit'; end if;
  if public.reserve_ai_call('capture', 'test-model', 0) is not null then raise exception 'a limit of 0 allowed a call'; end if;
  select count(*) into n from public.ai_usage;
  if n <> 5 then raise exception 'a refused call left a row'; end if;
  call_id := public.reserve_ai_call('label', 'test-model', 3);
  if call_id is null then raise exception 'the last call under the limit was refused'; end if;
  if public.reserve_ai_call('rerank', 'test-model', 3) is not null then raise exception 'a reserved call was not counted'; end if;

  -- A route the budget does not count cannot be reserved, so a new one is never left out unnoticed. No limit is refused.
  begin
    perform public.reserve_ai_call('new-route', 'test-model', 100);
    raise exception 'an uncounted route was reserved';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform public.reserve_ai_call('capture', 'test-model', null);
    raise exception 'a call without a limit was reserved';
  exception when invalid_parameter_value then null;
  end;

  -- Tokens are filled in once; after that the row stays as it is.
  if not public.fill_ai_call(call_id, 'real-model', 1465, 132, 10, 0.0007) then raise exception 'the tokens were not filled in'; end if;
  if public.fill_ai_call(call_id, 'other-model', 1, 1, 0, 0) then raise exception 'the tokens were filled in twice'; end if;
  select count(*) into n from public.ai_usage
   where id = call_id and route = 'label' and model = 'real-model' and input_tokens = 1465 and output_tokens = 132
     and cache_read_tokens = 10 and cost_usd = 0.0007 and created_at = now();
  if n <> 1 then raise exception 'the filled-in row is not as expected'; end if;
  begin
    perform public.fill_ai_call(public.reserve_ai_call('capture', 'test-model', 100), 'test-model', -5, 0, 0, 0);
    raise exception 'negative tokens were filled in';
  exception when check_violation then null;
  end;
  if public.fill_ai_call(current_setting('test.b_call')::bigint, 'test-model', 1, 1, 0, 0) then
    raise exception 'user A filled in user B''s call';
  end if;
end $$;

set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
do $$
begin
  begin
    perform public.reserve_ai_call('capture', 'test-model', 100);
    raise exception 'anon could reserve a call';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.fill_ai_call(1, 'test-model', 1, 1, 0, 0);
    raise exception 'anon could fill in a call';
  exception when insufficient_privilege then null;
  end;
end $$;

reset role;
do $$
begin
  if exists (select 1 from public.ai_usage where id = current_setting('test.b_call')::bigint and input_tokens <> 0) then
    raise exception 'user B''s call was changed';
  end if;
end $$;
rollback;

select 'ai_usage: all checks passed' as result;
