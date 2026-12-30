-- Milestone 4: body weight, logged by hand and only if the user wants to. One a day, always in kg.
-- Nothing else reads this table: not the targets, not the plan, not the weekly review, not the coach.
create table public.body_weights (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  -- the user's local day
  day date not null,
  -- Four decimals, so a weight typed in pounds comes back the same. The limits repeat WEIGHT_LIMITS_KG in
  -- packages/shared/src/weight.ts, and those of daily_targets.
  weight_kg numeric(7, 4) not null check (weight_kg between 35 and 300),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint body_weights_one_a_day unique (user_id, day)
);

alter table public.body_weights enable row level security;

create policy "body_weights_own" on public.body_weights
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
