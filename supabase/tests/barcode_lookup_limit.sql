-- Checks the limit on barcode lookups: each person has their own, only the last 24 hours count, a barcode that was not
-- found is remembered for 7 days for everyone, old rows go as new ones are written, and the app itself can reach none
-- of it. Run after the migration. Everything is rolled back.
begin;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'rls-a@test.local'),
  ('00000000-0000-0000-0000-00000000000b', 'rls-b@test.local');

-- Refused by the grants themselves, so a policy added by mistake would not open them.
do $$
declare
  role_name text;
  table_name text;
  privilege text;
begin
  foreach table_name in array array['public.barcode_lookups', 'public.barcode_misses'] loop
    if not (select relrowsecurity from pg_class where oid = table_name::regclass) then
      raise exception '% has no row-level security', table_name;
    end if;
    foreach role_name in array array['anon', 'authenticated'] loop
      foreach privilege in array array['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE'] loop
        if has_table_privilege(role_name, table_name, privilege) then
          raise exception '% may % %', role_name, privilege, table_name;
        end if;
      end loop;
    end loop;
  end loop;
  foreach role_name in array array['anon', 'authenticated'] loop
    if has_function_privilege(role_name, 'public.reserve_barcode_lookup(uuid, text, integer)', 'EXECUTE')
      or has_function_privilege(role_name, 'public.remember_barcode_miss(text)', 'EXECUTE') then
      raise exception '% may call the functions', role_name;
    end if;
  end loop;
end $$;

-- As the Edge Function runs them.
set local role service_role;
do $$
declare
  a constant uuid := '00000000-0000-0000-0000-00000000000a';
  b constant uuid := '00000000-0000-0000-0000-00000000000b';
  code constant text := '0036000291452';
  answer text;
  n integer;
begin
  -- Over a day old, so neither counts; both go with the next lookup, whoever makes it.
  insert into public.barcode_lookups (user_id, asked_at) values (a, now() - interval '25 hours'), (b, now() - interval '3 days');

  answer := public.reserve_barcode_lookup(a, code, 2);
  if answer <> 'ask' then raise exception 'the first lookup was answered %', answer; end if;
  select count(*) into n from public.barcode_lookups;
  if n <> 1 then raise exception '% lookups are kept, expected only the new one', n; end if;
  answer := public.reserve_barcode_lookup(a, code, 2);
  if answer <> 'ask' then raise exception 'the last lookup under the limit was answered %', answer; end if;
  answer := public.reserve_barcode_lookup(a, code, 2);
  if answer <> 'over' then raise exception 'a lookup at the limit was answered %', answer; end if;
  select count(*) into n from public.barcode_lookups where user_id = a;
  if n <> 2 then raise exception 'a refused lookup left a row'; end if;
  answer := public.reserve_barcode_lookup(b, code, 2);
  if answer <> 'ask' then raise exception 'user A used up the limit of user B: %', answer; end if;

  -- A miss answers everyone, also someone over the limit, and counts for nobody.
  perform public.remember_barcode_miss(code);
  if public.reserve_barcode_lookup(a, code, 2) <> 'missed' or public.reserve_barcode_lookup(b, code, 2) <> 'missed' then
    raise exception 'a miss was not remembered';
  end if;
  select count(*) into n from public.barcode_lookups;
  if n <> 3 then raise exception 'a remembered miss was counted as a lookup'; end if;
  if public.reserve_barcode_lookup(b, '96385074', 2) <> 'ask' then raise exception 'a miss answered for another barcode'; end if;

  -- After 7 days it is asked about again, and a new miss starts over and clears out the old ones.
  update public.barcode_misses set missed_at = now() - interval '8 days';
  if public.reserve_barcode_lookup(b, code, 100) <> 'ask' then raise exception 'an old miss still counts'; end if;
  insert into public.barcode_misses (barcode, missed_at) values ('96385074', now() - interval '8 days');
  perform public.remember_barcode_miss(code);
  if (select array_agg(barcode) from public.barcode_misses) <> array[code] then raise exception 'old misses are kept'; end if;
  if public.reserve_barcode_lookup(b, code, 100) <> 'missed' then raise exception 'a new miss of an old one was not remembered'; end if;

  begin
    perform public.remember_barcode_miss('not a barcode');
    raise exception 'something other than a barcode was remembered';
  exception when check_violation then null;
  end;
  begin
    perform public.reserve_barcode_lookup(a, '96385074', null);
    raise exception 'a lookup without a limit was reserved';
  exception when invalid_parameter_value then null;
  end;
end $$;

-- Deleting an account takes its rows along.
reset role;
delete from auth.users where id = '00000000-0000-0000-0000-00000000000a';
do $$
begin
  if exists (select 1 from public.barcode_lookups where user_id = '00000000-0000-0000-0000-00000000000a') then
    raise exception 'lookups of a deleted account are kept';
  end if;
end $$;
rollback;

select 'barcode_lookup_limit: all checks passed' as result;
