-- Milestone 2, slice 3: the one ongoing conversation with the coach. A message of yours is saved at once; its
-- reply starts pending and is filled in when the model has answered, so closing the app loses nothing.
-- The lengths and lists repeat COACH_LIMITS and COACH_SAFETY in packages/shared/src/coach.ts.
create table public.coach_messages (
  -- made by the app for your messages, so sending one again is still one message
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  role text not null check (role in ('user', 'coach')),
  content text not null default '' check (length(content) <= 4000),
  status text not null default 'done' check (status in ('done', 'pending', 'failed')),
  reply_to uuid,
  -- which safety rule answered, on the message and on its reply
  safety text check (safety in ('emergency', 'self_harm', 'eating_concern', 'pain', 'illness', 'compensation', 'no_food')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- one reply per message
  constraint coach_messages_one_reply unique (reply_to),
  constraint coach_messages_owner_key unique (id, user_id),
  -- both columns, so a reply can only answer a message of the same user (a plain foreign key ignores row-level security)
  constraint coach_messages_reply_to_own foreign key (reply_to, user_id)
    references public.coach_messages (id, user_id) on delete cascade,
  constraint coach_messages_user_rows
    check (role <> 'user' or (reply_to is null and status = 'done' and length(content) between 1 and 2000)),
  constraint coach_messages_coach_rows
    check (role <> 'coach' or (reply_to is not null and (status <> 'done' or length(content) > 0)))
);

create index coach_messages_user_created_idx on public.coach_messages (user_id, created_at desc);

alter table public.coach_messages enable row level security;

create policy "coach_messages_own" on public.coach_messages
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
