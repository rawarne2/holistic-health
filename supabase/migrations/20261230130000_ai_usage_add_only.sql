-- Milestone 5: the daily AI budget counts a user's ai_usage rows, so nobody signed in may take one away or change one.
-- Row-level security already refuses that, because no policy allows it. Without the grants, a policy added by mistake
-- later would not open it. Deleting an account still deletes its rows: a cascade runs as the table's owner.
--
-- Users can still add rows of their own, because the API writes as the user. That can only use up their own budget.
revoke update, delete, truncate on public.ai_usage from anon, authenticated;

-- No row counts backwards, should the budget ever add up tokens or cost.
alter table public.ai_usage
  add constraint ai_usage_not_negative
  check (input_tokens >= 0 and output_tokens >= 0 and cache_read_tokens >= 0 and cost_usd >= 0);
