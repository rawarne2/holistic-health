-- Checks coach_state: each user sees and changes only their own row, it cannot be deleted, and clearing the chat
-- leaves it. Run after the coach_quiet_hours migration. Everything is rolled back.
begin;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'rls-a@test.local'),
  ('00000000-0000-0000-0000-00000000000b', 'rls-b@test.local');
insert into public.coach_state (user_id, eating_concern_at) values ('00000000-0000-0000-0000-00000000000b', '2026-12-01T00:00:00Z');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}', true);

do $$
declare
  user_b constant uuid := '00000000-0000-0000-0000-00000000000b';
  m constant uuid := '80000000-0000-0000-0000-0000000000a1';
  n integer;
begin
  select count(*) into n from public.coach_state;
  if n <> 0 then raise exception 'RLS FAIL: user A sees % rows of others', n; end if;

  -- Written once, then written again.
  insert into public.coach_state (eating_concern_at) values (now() - interval '1 hour');
  insert into public.coach_state (user_id, eating_concern_at) values (auth.uid(), now())
    on conflict (user_id) do update set eating_concern_at = excluded.eating_concern_at;
  select count(*) into n from public.coach_state where eating_concern_at = now();
  if n <> 1 then raise exception 'the time was not updated'; end if;

  -- Clearing the chat does not end the quiet hours, and neither does deleting the row.
  insert into public.coach_messages (id, role, content, safety) values (m, 'user', 'Hi', 'eating_concern');
  insert into public.coach_messages (role, content, reply_to, safety) values ('coach', 'Hi', m, 'long_fast');
  delete from public.coach_messages where role = 'user';
  delete from public.coach_state;
  select count(*) into n from public.coach_state where eating_concern_at is not null;
  if n <> 1 then raise exception 'the quiet hours were lost'; end if;

  -- Another user's row cannot be changed or written.
  update public.coach_state set eating_concern_at = null where user_id = user_b;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'RLS FAIL: user A changed user B''s row'; end if;
  begin
    update public.coach_state set user_id = user_b;
    raise exception 'RLS FAIL: user A gave a row to user B';
  exception when insufficient_privilege or unique_violation then null;
  end;
  begin
    insert into public.coach_state (user_id) values (user_b);
    raise exception 'RLS FAIL: user A wrote as user B';
  exception when insufficient_privilege or unique_violation then null;
  end;
end $$;

-- Someone who is not signed in sees nothing.
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
do $$
declare n integer;
begin
  begin
    select count(*) into n from public.coach_state;
    if n <> 0 then raise exception 'RLS FAIL: anon sees % rows', n; end if;
  exception when insufficient_privilege then null;
  end;
end $$;

rollback;

select 'coach_state: all checks passed' as result;
