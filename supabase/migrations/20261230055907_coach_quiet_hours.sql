-- Milestone 2, slice 3: what the coach must remember apart from the conversation.
-- After an eating concern the coach leaves numbers out for 24 hours. The time is kept here, not on the messages,
-- so clearing the chat does not end it. Only when, never what was said.
create table public.coach_state (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  eating_concern_at timestamptz
);

alter table public.coach_state enable row level security;

-- No delete: the row goes with the account.
create policy "coach_state_select_own" on public.coach_state
  for select to authenticated using (user_id = (select auth.uid()));
create policy "coach_state_insert_own" on public.coach_state
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "coach_state_update_own" on public.coach_state
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- Quiet hours already running when this is applied.
insert into public.coach_state (user_id, eating_concern_at)
  select user_id, max(updated_at) from public.coach_messages where safety = 'eating_concern' group by user_id;

-- A fast of more than about a day has its own written reply. The list repeats COACH_SAFETY in packages/shared/src/coach.ts.
alter table public.coach_messages drop constraint coach_messages_safety_check;
alter table public.coach_messages add constraint coach_messages_safety_check
  check (safety in ('emergency', 'self_harm', 'eating_concern', 'pain', 'illness', 'long_fast', 'compensation', 'no_food'));
