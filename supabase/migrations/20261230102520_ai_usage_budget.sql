-- Milestone 5: a daily limit on AI calls for each person. The API reserves a call here before it asks a model, and makes
-- no call without a reservation, so a call counts however it ends: a timeout, an unreadable answer, a sign-in that
-- expired on the way. What the call used is filled in afterwards; if that fails, only that detail is lost.

-- Rows are only ever added, so the count cannot be brought down. Row-level security already refused changing and
-- deleting, because no policy allows it. Without the grants, a policy added by mistake later would not open it.
-- Deleting an account still deletes its rows: a cascade runs as the table's owner.
revoke update, delete, truncate on public.ai_usage from anon, authenticated;

alter table public.ai_usage
  add constraint ai_usage_not_negative
  check (input_tokens >= 0 and output_tokens >= 0 and cache_read_tokens >= 0 and cost_usd >= 0);

-- Counts a call before it is made and returns its id, or null when the caller has made p_limit calls in the last
-- 24 hours. Runs as the caller, so row-level security applies.
--
-- The limit comes from the API, which acts on the answer. Someone who calls this themselves, with any limit, gets a row
-- that counts against them and no AI call.
create function public.reserve_ai_call(p_route text, p_model text, p_limit integer)
returns bigint
language plpgsql volatile security invoker set search_path = ''
as $$
declare
  me constant uuid := (select auth.uid());
  -- Not the coach's routes: its safety check must run however much AI was used, and its model is local and free.
  counted constant text[] := array['capture', 'label', 'modify', 'rerank'];
  used integer;
  reserved bigint;
begin
  -- "is not true" also refuses a missing route, which "not" would let through.
  if (p_route = any (counted)) is not true or p_limit is null then
    raise exception 'Not a call the budget counts' using errcode = '22023';
  end if;
  -- One reservation at a time for each user, so calls made at once cannot all find the last one free.
  perform pg_advisory_xact_lock(hashtextextended('ai_usage:' || me::text, 0));
  select count(*) into used from public.ai_usage
   where user_id = me and route = any (counted) and created_at > now() - interval '24 hours';
  if used >= p_limit then return null; end if;
  insert into public.ai_usage (route, model, input_tokens, output_tokens) values (p_route, p_model, 0, 0)
  returning id into reserved;
  return reserved;
end;
$$;

-- Fills in what a reserved call used, once: true when it did, false when there was nothing to fill in. The model is set
-- too, because a provider can answer with another one than was asked for.
--
-- Security definer, because nobody signed in may change these rows. What keeps that narrow: only the caller's own row,
-- only while it has no tokens and no cost, and never its route or time, which are what the budget counts.
create function public.fill_ai_call(
  p_id bigint, p_model text, p_input_tokens integer, p_output_tokens integer, p_cache_read_tokens integer, p_cost_usd numeric
)
returns boolean
language plpgsql volatile security definer set search_path = ''
as $$
begin
  update public.ai_usage
     set model = p_model, input_tokens = p_input_tokens, output_tokens = p_output_tokens,
         cache_read_tokens = p_cache_read_tokens, cost_usd = p_cost_usd
   where id = p_id and user_id = (select auth.uid())
     and input_tokens = 0 and output_tokens = 0 and cache_read_tokens = 0 and cost_usd is null;
  return found;
end;
$$;

revoke execute on function public.reserve_ai_call(text, text, integer) from public, anon;
grant execute on function public.reserve_ai_call(text, text, integer) to authenticated;
revoke execute on function public.fill_ai_call(bigint, text, integer, integer, integer, numeric) from public, anon;
grant execute on function public.fill_ai_call(bigint, text, integer, integer, integer, numeric) to authenticated;
