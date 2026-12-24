import { CoachMessageSchema, type CoachMessage } from '@hh/shared';

import { postCoach } from '@/lib/api';
import { uuidFrom, type OutgoingMessage } from '@/lib/coach-logic';
import { signedInUserId } from '@/lib/foods';
// Also loads the crypto.getRandomValues that newMessageId uses.
import { supabase } from '@/lib/supabase';

const MESSAGE_COLUMNS = 'id, role, content, status, reply_to, safety, created_at, updated_at';
/** Older messages are not shown. */
const SHOWN_ROWS = 100;

/** The newest messages and replies, newest first. */
async function newestMessages(): Promise<CoachMessage[]> {
  const { data, error } = await supabase
    .from('coach_messages')
    .select(MESSAGE_COLUMNS)
    .order('created_at', { ascending: false })
    // A message and its reply can share a time. The reply ("coach") first, so the limit never cuts off only the reply.
    .order('role')
    .limit(SHOWN_ROWS);
  if (error) throw new Error(error.message);
  return CoachMessageSchema.array().parse(data);
}

export const coachQuery = { queryKey: ['coach'] as ['coach'], queryFn: newestMessages };

export const newMessageId = () => uuidFrom(crypto.getRandomValues(new Uint8Array(16)));

/** Sends a message, or asks again for a reply that failed. Done once the server has it; the reply is fetched later. */
export async function askCoach({ id, text }: OutgoingMessage): Promise<void> {
  await postCoach({ id, text, time_zone: Intl.DateTimeFormat().resolvedOptions().timeZone });
}

/** Deletes the whole conversation. */
export async function clearCoach(): Promise<void> {
  const userId = await signedInUserId();
  const { error } = await supabase.from('coach_messages').delete().eq('user_id', userId);
  if (error) throw new Error(error.message);
}
