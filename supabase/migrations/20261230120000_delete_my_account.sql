-- Milestone 5: a signed-in user deletes their own account (App Store guideline 5.1.1(v)).
-- Every table with user data references auth.users "on delete cascade", so deleting the user deletes all of it.
--
-- Security definer, because nobody signed in may delete from auth.users. What keeps that narrow: it takes no
-- argument, so the only account it can name is the caller's own, from their verified token; and it does one thing.
-- The other way, an API route with the project's secret key, would put a key that can read and change everyone's data
-- on another server to do the same.
create function public.delete_my_account()
returns void
language plpgsql volatile security definer
set search_path = ''
-- If row-level security ever applied to the function's owner, the check below would see no photos and the delete no
-- user, both silently. With this the query fails instead.
set row_security = off
as $$
declare
  me constant uuid := (select auth.uid());
begin
  if me is null then
    raise exception 'Sign in first' using errcode = '42501';
  end if;
  -- Files go only through the Storage API: deleting their rows here would leave the files behind with no owner. The app
  -- deletes them first, and an account is never deleted while one is left.
  if exists (
    select 1 from storage.objects o
     where o.owner_id = me::text or (storage.foldername(o.name))[1] = me::text
  ) then
    raise exception 'Delete the stored photos first' using errcode = '55000';
  end if;
  -- No row is not an error: the account is already gone, and the first answer was lost on the way.
  delete from auth.users where id = me;
end;
$$;

revoke execute on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
