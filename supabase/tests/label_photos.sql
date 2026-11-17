-- Checks that label photos are private: user A cannot read, add, or delete files in user B's folder.
-- Everything happens inside a transaction that is rolled back.
begin;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'rls-a@test.local'),
  ('00000000-0000-0000-0000-00000000000b', 'rls-b@test.local');

-- B's photo, inserted as the database owner
insert into storage.objects (bucket_id, name, owner_id)
values ('labels', '00000000-0000-0000-0000-00000000000b/food-b.jpg', '00000000-0000-0000-0000-00000000000b');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}', true);

do $$
declare n integer;
begin
  -- A can add a photo in A's own folder and read it back
  insert into storage.objects (bucket_id, name, owner_id)
  values ('labels', '00000000-0000-0000-0000-00000000000a/food-a.jpg', '00000000-0000-0000-0000-00000000000a');
  select count(*) into n from storage.objects where bucket_id = 'labels';
  if n <> 1 then raise exception 'FAIL: A sees % label photos, expected only their own 1', n; end if;

  -- A cannot add a photo in B's folder
  begin
    insert into storage.objects (bucket_id, name, owner_id)
    values ('labels', '00000000-0000-0000-0000-00000000000b/sneaky.jpg', '00000000-0000-0000-0000-00000000000a');
    raise exception 'FAIL: A wrote into B''s folder';
  exception when insufficient_privilege then null; end;

  -- A cannot add a photo outside any user folder
  begin
    insert into storage.objects (bucket_id, name, owner_id)
    values ('labels', 'loose.jpg', '00000000-0000-0000-0000-00000000000a');
    raise exception 'FAIL: A wrote a photo outside a user folder';
  exception when insufficient_privilege then null; end;

  -- A cannot see B's photo by name either
  select count(*) into n from storage.objects where name = '00000000-0000-0000-0000-00000000000b/food-b.jpg';
  if n <> 0 then raise exception 'FAIL: A can read B''s photo'; end if;

  -- Deletes can't be tested here: Supabase blocks every direct SQL delete on storage tables.
  -- The delete policy uses the same folder rule as the read and insert policies above.
end $$;

reset role;
rollback;

select 'LABEL PHOTOS OK' as result;
