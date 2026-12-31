-- A limit on how often one person can make barcode-lookup ask Open Food Facts, whose own limit is shared by everyone,
-- and a short memory of barcodes it did not know. Two tables, so nothing says who looked up which barcode.
-- Only the Edge Function uses them, with the secret key. Row-level security is on and no policy lets the app in.

-- One row for each lookup that asks Open Food Facts: who and when, not what.
create table public.barcode_lookups (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  asked_at timestamptz not null default now()
);
create index barcode_lookups_user_asked_idx on public.barcode_lookups (user_id, asked_at);

-- Barcodes Open Food Facts did not know, or knew too little about, and when it last said so.
create table public.barcode_misses (
  barcode text primary key constraint barcode_misses_normalized check (barcode ~ '^([0-9]{8}|[0-9]{13})$'),
  missed_at timestamptz not null default now()
);

alter table public.barcode_lookups enable row level security;
alter table public.barcode_misses enable row level security;
revoke all on public.barcode_lookups, public.barcode_misses from anon, authenticated;
grant select, insert, update, delete on public.barcode_lookups, public.barcode_misses to service_role;

-- Whether p_user may have Open Food Facts asked about p_barcode now:
--   'missed'  it did not know this barcode in the last 7 days, whoever asked. Counts for nobody.
--   'over'    p_user has made p_limit lookups in the last 24 hours.
--   'ask'     yes, and it is counted, before it is made, so lookups made at once cannot slip past the limit.
create function public.reserve_barcode_lookup(p_user uuid, p_barcode text, p_limit integer)
returns text
language plpgsql volatile security invoker set search_path = ''
as $$
declare
  used integer;
begin
  if p_user is null or p_barcode is null or p_limit is null then
    raise exception 'A lookup needs a user, a barcode and a limit' using errcode = '22023';
  end if;
  if exists (select 1 from public.barcode_misses where barcode = p_barcode and missed_at > now() - interval '7 days') then
    return 'missed';
  end if;
  -- One reservation at a time for each user, so two cannot both find the last one free.
  perform pg_advisory_xact_lock(hashtextextended('barcode_lookups:' || p_user::text, 0));
  select count(*) into used from public.barcode_lookups
   where user_id = p_user and asked_at > now() - interval '24 hours';
  if used >= p_limit then return 'over'; end if;
  insert into public.barcode_lookups (user_id) values (p_user);
  -- Everyone's rows that no longer count go now. Rows another lookup is already deleting are left to it.
  delete from public.barcode_lookups where id in (
    select id from public.barcode_lookups where asked_at <= now() - interval '24 hours' for update skip locked
  );
  return 'ask';
end;
$$;

-- Remembers for 7 days that Open Food Facts has nothing to use for p_barcode, and forgets older misses.
create function public.remember_barcode_miss(p_barcode text)
returns void
language plpgsql volatile security invoker set search_path = ''
as $$
begin
  insert into public.barcode_misses (barcode) values (p_barcode)
  on conflict (barcode) do update set missed_at = now();
  delete from public.barcode_misses where barcode in (
    select barcode from public.barcode_misses where missed_at <= now() - interval '7 days' for update skip locked
  );
end;
$$;

revoke execute on function public.reserve_barcode_lookup(uuid, text, integer) from public, anon, authenticated;
grant execute on function public.reserve_barcode_lookup(uuid, text, integer) to service_role;
revoke execute on function public.remember_barcode_miss(text) from public, anon, authenticated;
grant execute on function public.remember_barcode_miss(text) to service_role;
