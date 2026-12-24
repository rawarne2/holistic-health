-- One reply being written per user at a time, settled by the database: the API's own check cannot see another
-- request that is saving at the same moment. A lost reply is marked failed before the next message is saved.
create unique index coach_messages_one_pending on public.coach_messages (user_id) where status = 'pending';
