-- Checks coach_messages: each user sees and changes only their own conversation, a message has one reply, and
-- a reply answers a message of the same user. Run after the coach_messages migration. Everything is rolled back.
begin;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'rls-a@test.local'),
  ('00000000-0000-0000-0000-00000000000b', 'rls-b@test.local');

-- User B's conversation, written as the owner of the table.
insert into public.coach_messages (id, user_id, role, content) values
  ('80000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-00000000000b', 'user', 'Hello from B'),
  ('80000000-0000-0000-0000-0000000000b3', '00000000-0000-0000-0000-00000000000b', 'user', 'Still waiting'),
  ('80000000-0000-0000-0000-0000000000b4', '00000000-0000-0000-0000-00000000000b', 'user', 'Being answered');
insert into public.coach_messages (id, user_id, role, content, reply_to) values
  ('80000000-0000-0000-0000-0000000000b2', '00000000-0000-0000-0000-00000000000b', 'coach', 'Hello B', '80000000-0000-0000-0000-0000000000b1');
-- User B is waiting for a reply, which must not hold up user A.
insert into public.coach_messages (user_id, role, status, reply_to) values
  ('00000000-0000-0000-0000-00000000000b', 'coach', 'pending', '80000000-0000-0000-0000-0000000000b4');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}', true);

do $$
declare
  user_a constant uuid := '00000000-0000-0000-0000-00000000000a';
  user_b constant uuid := '00000000-0000-0000-0000-00000000000b';
  a1 constant uuid := '80000000-0000-0000-0000-0000000000a1';
  a2 constant uuid := '80000000-0000-0000-0000-0000000000a2';
  a3 constant uuid := '80000000-0000-0000-0000-0000000000a3';
  b1 constant uuid := '80000000-0000-0000-0000-0000000000b1';
  b3 constant uuid := '80000000-0000-0000-0000-0000000000b3';
  n integer;
  bad record;
begin
  -- A message, its pending reply, then the answer.
  insert into public.coach_messages (id, role, content) values (a1, 'user', 'How am I doing today?');
  insert into public.coach_messages (role, status, reply_to) values ('coach', 'pending', a1);
  update public.coach_messages set status = 'done', content = 'Well.', safety = null where reply_to = a1;
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'expected to fill in 1 reply, got %', n; end if;
  select count(*) into n from public.coach_messages;
  if n <> 2 then raise exception 'user A sees % messages, expected their own 2', n; end if;

  -- The same message again, or a second reply to it, is refused.
  begin
    insert into public.coach_messages (id, role, content) values (a1, 'user', 'Again');
    raise exception 'the same message was saved twice';
  exception when unique_violation then null;
  end;
  begin
    insert into public.coach_messages (role, status, reply_to) values ('coach', 'pending', a1);
    raise exception 'a second reply was accepted';
  exception when unique_violation then null;
  end;

  -- One reply at a time: a second pending one waits until the first is done or failed.
  insert into public.coach_messages (id, role, content) values (a2, 'user', 'And tomorrow?'), (a3, 'user', 'And Friday?');
  insert into public.coach_messages (role, status, reply_to) values ('coach', 'pending', a2);
  begin
    insert into public.coach_messages (role, status, reply_to) values ('coach', 'pending', a3);
    raise exception 'two replies were pending at once';
  exception when unique_violation then null;
  end;
  update public.coach_messages set status = 'failed' where reply_to = a2;
  insert into public.coach_messages (role, status, reply_to) values ('coach', 'pending', a3);
  begin
    update public.coach_messages set status = 'pending' where reply_to = a2;
    raise exception 'a failed reply went back to pending beside another';
  exception when unique_violation then null;
  end;
  delete from public.coach_messages where id in (a2, a3);

  -- Rows the table must refuse.
  for bad in
    select * from (values
      ('an empty message',            'user',   '',                 'done',    null::uuid, null),
      ('a message that is too long',  'user',   repeat('x', 2001),  'done',    null,       null),
      ('a message that is pending',   'user',   'Hi',               'pending', null,       null),
      ('a message that is a reply',   'user',   'Hi',               'done',    a1,         null),
      ('a reply to nothing',          'coach',  'Hi',               'done',    null,       null),
      ('a finished reply, no text',   'coach',  '',                 'done',    a1,         null),
      ('a reply that is too long',    'coach',  repeat('x', 4001),  'done',    a1,         null),
      ('an unknown role',             'system', 'Hi',               'done',    null,       null),
      ('an unknown status',           'coach',  'Hi',               'lost',    a1,         null),
      ('an unknown safety rule',      'user',   'Hi',               'done',    null,       'other')
    ) as t(label, role, content, status, reply_to, safety)
  loop
    begin
      -- Its own message is freed first, so only the rule under test can refuse the row.
      delete from public.coach_messages where reply_to = a1;
      insert into public.coach_messages (role, content, status, reply_to, safety)
      values (bad.role, bad.content, bad.status, bad.reply_to, bad.safety);
    exception when check_violation then continue;
    end;
    raise exception 'accepted: %', bad.label;
  end loop;

  -- Another user's conversation cannot be read, changed, deleted, or written to.
  select count(*) into n from public.coach_messages where user_id = user_b;
  if n <> 0 then raise exception 'RLS FAIL: user A reads user B''s messages'; end if;
  update public.coach_messages set content = 'changed by A' where id = b1;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'RLS FAIL: user A changed user B''s message'; end if;
  delete from public.coach_messages where user_id = user_b;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'RLS FAIL: user A deleted user B''s messages'; end if;
  begin
    insert into public.coach_messages (user_id, role, content) values (user_b, 'user', 'From A');
    raise exception 'RLS FAIL: user A wrote as user B';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.coach_messages (role, content, reply_to) values ('coach', 'From A', b3);
    raise exception 'user A answered user B''s message';
  exception when foreign_key_violation then null;
  end;
  begin
    update public.coach_messages set user_id = user_b where id = a1;
    raise exception 'RLS FAIL: user A gave a message to user B';
  exception when insufficient_privilege or foreign_key_violation then null;
  end;

  -- Clearing the chat: deleting your messages takes their replies along.
  delete from public.coach_messages where role = 'user';
  select count(*) into n from public.coach_messages;
  if n <> 0 then raise exception 'clearing left % messages', n; end if;
end $$;

-- Someone who is not signed in sees nothing.
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
do $$
declare n integer;
begin
  begin
    select count(*) into n from public.coach_messages;
    if n <> 0 then raise exception 'RLS FAIL: anon sees % messages', n; end if;
  exception when insufficient_privilege then null;
  end;
end $$;

reset role;
do $$
declare n integer;
begin
  select count(*) into n from public.coach_messages where user_id = '00000000-0000-0000-0000-00000000000b' and content <> 'changed by A';
  if n <> 5 then raise exception 'user B''s conversation did not survive user A'; end if;
end $$;

rollback;

select 'coach_messages: all checks passed' as result;
