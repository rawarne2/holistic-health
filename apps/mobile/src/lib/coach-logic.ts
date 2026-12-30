import { COACH_LIMITS, type CoachMessage } from '@hh/shared';

/** One row of the chat. A reply's key stays the same from "Thinking…" to its text. */
export type ThreadItem = { key: string; messageId: string } & (
  | { kind: 'yours'; text: string }
  | { kind: 'reply'; text: string }
  | { kind: 'thinking' }
  /** No reply came: `question` is your message, to ask again with. `stuck` when it was still pending after 3 minutes. */
  | { kind: 'failed'; question: string; stuck: boolean }
);

/** A message as it is sent. The id is made here, so sending it again is still one message. */
export type OutgoingMessage = { id: string; text: string };

const isStuck = (since: string, now: number) => now - Date.parse(since) > COACH_LIMITS.stuckMs;

function replyItem(message: CoachMessage, reply: CoachMessage | undefined, now: number): ThreadItem {
  const base = { key: `reply-${message.id}`, messageId: message.id };
  if (reply?.status === 'done') return { ...base, kind: 'reply', text: reply.content };
  // No reply row: just sent and not fetched yet, or the server stopped before writing one.
  const stuck = reply?.status !== 'failed' && isStuck(reply?.updated_at ?? message.created_at, now);
  if (reply?.status === 'failed' || stuck) return { ...base, kind: 'failed', question: message.content, stuck };
  return { ...base, kind: 'thinking' };
}

/**
 * The chat, newest first, from rows ordered newest first. Each reply is right after (here: before) its message,
 * whatever time it was written. A reply whose message is not among the rows is left out.
 */
export function joinThread(rows: CoachMessage[], now: number): ThreadItem[] {
  const replies = new Map(rows.filter((row) => row.role === 'coach').map((row) => [row.reply_to, row]));
  return rows
    .filter((row) => row.role === 'user')
    .flatMap((message) => [
      replyItem(message, replies.get(message.id), now),
      { key: message.id, messageId: message.id, kind: 'yours' as const, text: message.content },
    ]);
}

/** A reply is being written: look for it, and hold Send and Clear chat. */
export const isWaiting = (thread: ThreadItem[]) => thread.some((item) => item.kind === 'thinking');

/** The text as it would be sent, or null when Send is not allowed. `thread` is undefined until it has loaded. */
export function sendableText(text: string, { thread, busy }: { thread: ThreadItem[] | undefined; busy: boolean }): string | null {
  const trimmed = text.trim();
  if (busy || !thread || isWaiting(thread) || trimmed === '' || trimmed.length > COACH_LIMITS.message) return null;
  return trimmed;
}

/** The rows with a message the server has just accepted, until they are fetched again. */
export function withSent(rows: CoachMessage[], { id, text }: OutgoingMessage, now: Date): CoachMessage[] {
  if (rows.some((row) => row.id === id)) return rows;
  const at = now.toISOString();
  return [
    { id, role: 'user', content: text, status: 'done', reply_to: null, safety: null, created_at: at, updated_at: at },
    ...rows,
  ];
}

/** The message to send: the last one that failed if its text is unchanged (it may have been saved), else a new one. */
export const attemptFor = (failed: OutgoingMessage | null, text: string, newId: () => string): OutgoingMessage =>
  failed?.text === text ? failed : { id: newId(), text };

/** What stays in the field once `sent` was accepted: anything typed after it meanwhile. */
export function textAfterSend(current: string, sent: string): string {
  const typed = current.trimStart();
  return typed.startsWith(sent) ? typed.slice(sent.length).trimStart() : current;
}

/** Replies that were being written in `before` and have arrived, or failed, in `after`. */
export function arrivals(before: ThreadItem[], after: ThreadItem[]): Extract<ThreadItem, { kind: 'reply' | 'failed' }>[] {
  const waiting = new Set(before.filter((item) => item.kind === 'thinking').map((item) => item.key));
  return after.filter((item) => item.kind === 'reply' || item.kind === 'failed').filter((item) => waiting.has(item.key));
}

/**
 * Whether one of these arrivals is a fixed safety reply: the quiet hours may have started. Any of them counts, since
 * an eating concern can be behind a graver one.
 */
export const hasSafetyReply = (arrived: Pick<ThreadItem, 'messageId'>[], rows: CoachMessage[]): boolean =>
  rows.some((row) => row.role === 'coach' && row.safety !== null && arrived.some(({ messageId }) => messageId === row.reply_to));

/** A version 4 UUID from 16 random bytes. React Native has crypto.getRandomValues here, but not crypto.randomUUID. */
export function uuidFrom(random: Uint8Array): string {
  const bytes = Uint8Array.from(random);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
}
