-- Milestone 2, slice 1: a user's daily calorie and macro targets. One row for each local day the targets
-- changed, holding the answers and the numbers together, so a past day keeps the targets it had.
-- The limits here repeat the app's safety rules (packages/shared/src/targets.ts): adults only, a calorie
-- floor by sex, and no faster pace than the app offers.
create table public.daily_targets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  -- the user's local day these targets start on
  effective_from date not null,
  kcal integer not null,
  protein_g integer not null check (protein_g between 0 and 2000),
  carbs_g integer not null check (carbs_g between 0 and 2000),
  fat_g integer not null check (fat_g between 0 and 2000),
  -- true when the user changed a calculated number by hand
  is_custom boolean not null default false,
  sex text not null check (sex in ('female', 'male', 'unspecified')),
  birth_date date not null,
  height_cm numeric not null check (height_cm between 120 and 230),
  weight_kg numeric not null check (weight_kg between 35 and 300),
  activity text not null check (activity in ('sedentary', 'light', 'moderate', 'very', 'extra')),
  goal text not null check (goal in ('lose', 'maintain', 'gain')),
  weekly_lb numeric not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint daily_targets_one_per_day unique (user_id, effective_from),
  constraint daily_targets_kcal_floor
    check (kcal >= case when sex = 'female' then 1200 else 1500 end and kcal <= 10000),
  constraint daily_targets_adults_only
    check (birth_date <= effective_from - interval '18 years'),
  constraint daily_targets_pace_fits_goal
    check (
      case goal
        when 'lose' then weekly_lb in (0.5, 1, 1.5)
        when 'gain' then weekly_lb in (0.25, 0.5)
        else weekly_lb = 0
      end
    )
);

alter table public.daily_targets enable row level security;

create policy "daily_targets_select_own" on public.daily_targets
  for select to authenticated
  using (user_id = (select auth.uid()));

create policy "daily_targets_insert_own" on public.daily_targets
  for insert to authenticated
  with check (user_id = (select auth.uid()));

create policy "daily_targets_update_own" on public.daily_targets
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy "daily_targets_delete_own" on public.daily_targets
  for delete to authenticated
  using (user_id = (select auth.uid()));
