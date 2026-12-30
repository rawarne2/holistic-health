-- Milestone 2, slice 4: check-ins, at most one quiet question a day about what may be missing from the log.
-- Only what was asked and answered is kept. Answers change nothing else: not the plan, not the targets.
-- The answers repeat FOOD_ANSWERS and TRAINING_ANSWERS in packages/shared/src/check-ins.ts.
create table public.check_ins (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  -- the user's local day it was asked on, and the day it asks about: that day, or the one before
  asked_on date not null,
  day date not null check (day between asked_on - 1 and asked_on),
  asks_food boolean not null,
  asks_training boolean not null,
  food_answer text check (food_answer in ('nothing_to_add')),
  training_answer text check (training_answer in ('still_planned', 'not_this_time')),
  dismissed_at timestamptz,
  created_at timestamptz not null default now(),
  -- one a day
  constraint check_ins_one_a_day unique (user_id, asked_on),
  constraint check_ins_asks_something check (asks_food or asks_training),
  constraint check_ins_answers_what_was_asked
    check ((food_answer is null or asks_food) and (training_answer is null or asks_training))
);

-- Never twice about the same part of the same day.
create unique index check_ins_food_once on public.check_ins (user_id, day) where asks_food;
create unique index check_ins_training_once on public.check_ins (user_id, day) where asks_training;

alter table public.check_ins enable row level security;

create policy "check_ins_own" on public.check_ins
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- The one switch.
alter table public.profiles add column check_ins_on boolean not null default true;
