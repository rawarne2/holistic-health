import { COACH_LIMITS, CoachRequestSchema, type CoachMessage } from '@hh/shared';
import { describe, expect, it } from '@jest/globals';

import { arrivals, attemptFor, hasSafetyReply, isWaiting, joinThread, sendableText, textAfterSend, uuidFrom, withSent } from './coach-logic';

const SENT = '2026-12-23T14:00:00.000Z';
const sentMs = Date.parse(SENT);

const yours = (id: string, content = id, created_at = SENT): CoachMessage => ({
  id,
  role: 'user',
  content,
  status: 'done',
  reply_to: null,
  safety: null,
  created_at,
  updated_at: created_at,
});
const reply = (to: string, status: CoachMessage['status'], content = '', updated_at = SENT): CoachMessage => ({
  id: `r-${to}`,
  role: 'coach',
  content,
  status,
  reply_to: to,
  safety: null,
  created_at: SENT,
  updated_at,
});

describe('joinThread', () => {
  it('puts each reply right after its message, newest first', () => {
    // As fetched: a reply can have the same created_at as its message, or come later than the next message.
    const rows = [reply('a', 'done', 'Answer a'), yours('b'), reply('b', 'done', 'Answer b'), yours('a')];
    expect(joinThread(rows, sentMs)).toEqual([
      { key: 'reply-b', messageId: 'b', kind: 'reply', text: 'Answer b' },
      { key: 'b', messageId: 'b', kind: 'yours', text: 'b' },
      { key: 'reply-a', messageId: 'a', kind: 'reply', text: 'Answer a' },
      { key: 'a', messageId: 'a', kind: 'yours', text: 'a' },
    ]);
  });

  it('shows a pending reply as thinking, and a failed one with the message to ask again', () => {
    expect(joinThread([reply('a', 'pending'), yours('a')], sentMs + 1000)[0]).toEqual({
      key: 'reply-a',
      messageId: 'a',
      kind: 'thinking',
    });
    expect(joinThread([reply('a', 'failed'), yours('a', 'Hello')], sentMs)[0]).toEqual({
      key: 'reply-a',
      messageId: 'a',
      kind: 'failed',
      question: 'Hello',
      stuck: false,
    });
  });

  it('calls a reply stuck after 3 minutes, counted from when it was last asked for', () => {
    const rows = [reply('a', 'pending'), yours('a')];
    expect(joinThread(rows, sentMs + COACH_LIMITS.stuckMs)[0].kind).toBe('thinking');
    expect(joinThread(rows, sentMs + COACH_LIMITS.stuckMs + 1)[0]).toMatchObject({ kind: 'failed', stuck: true });

    const askedAgain = [reply('a', 'pending', '', '2026-12-23T14:10:00.000Z'), yours('a')];
    expect(joinThread(askedAgain, Date.parse('2026-12-23T14:11:00.000Z'))[0].kind).toBe('thinking');
  });

  it('treats a message with no reply row as waiting, then stuck', () => {
    expect(joinThread([yours('a')], sentMs)[0].kind).toBe('thinking');
    expect(joinThread([yours('a')], sentMs + COACH_LIMITS.stuckMs + 1)[0]).toMatchObject({ kind: 'failed', stuck: true });
  });

  it('leaves out a reply whose message is older than the rows fetched', () => {
    expect(joinThread([reply('a', 'done', 'Answer')], sentMs)).toEqual([]);
  });
});

describe('isWaiting (when to poll)', () => {
  it('is true only while a reply is pending', () => {
    expect(isWaiting(joinThread([reply('a', 'pending'), yours('a')], sentMs))).toBe(true);
    expect(isWaiting(joinThread([reply('a', 'pending'), yours('a')], sentMs + COACH_LIMITS.stuckMs + 1))).toBe(false);
    expect(isWaiting(joinThread([reply('a', 'failed'), yours('a')], sentMs))).toBe(false);
    expect(isWaiting(joinThread([reply('a', 'done', 'Hi'), yours('a')], sentMs))).toBe(false);
    expect(isWaiting([])).toBe(false);
  });
});

describe('sendableText (when Send is allowed)', () => {
  const idle = { thread: [], busy: false };

  it('is the trimmed text', () => {
    expect(sendableText('  How am I doing? \n', idle)).toBe('How am I doing?');
  });

  it('is null when empty, too long, busy, still loading, or while a reply is being written', () => {
    expect(sendableText(' \n ', idle)).toBeNull();
    expect(sendableText('x'.repeat(COACH_LIMITS.message), idle)).not.toBeNull();
    expect(sendableText('x'.repeat(COACH_LIMITS.message + 1), idle)).toBeNull();
    expect(sendableText('Hi', { ...idle, busy: true })).toBeNull();
    expect(sendableText('Hi', { ...idle, thread: undefined })).toBeNull();
    expect(sendableText('Hi', { ...idle, thread: joinThread([yours('a')], sentMs) })).toBeNull();
  });

  it('is allowed after a failed or stuck reply', () => {
    expect(sendableText('Hi', { ...idle, thread: joinThread([reply('a', 'failed'), yours('a')], sentMs) })).toBe('Hi');
    const later = sentMs + COACH_LIMITS.stuckMs + 1;
    expect(sendableText('Hi', { ...idle, thread: joinThread([reply('a', 'pending'), yours('a')], later) })).toBe('Hi');
  });
});

describe('withSent', () => {
  it('shows a message just accepted, waiting for its reply, before it is fetched', () => {
    const rows = withSent([reply('a', 'done', 'Hi'), yours('a')], { id: 'b', text: 'Next' }, new Date(sentMs));
    expect(joinThread(rows, sentMs).slice(0, 2)).toEqual([
      { key: 'reply-b', messageId: 'b', kind: 'thinking' },
      { key: 'b', messageId: 'b', kind: 'yours', text: 'Next' },
    ]);
  });

  it('does not add a message already there', () => {
    const rows = [reply('a', 'done', 'Hi'), yours('a')];
    expect(withSent(rows, { id: 'a', text: 'a' }, new Date(sentMs))).toBe(rows);
  });
});

describe('attemptFor', () => {
  it('keeps the id when the same text is sent again, so it stays one message', () => {
    const first = attemptFor(null, 'Hi', () => 'one');
    expect(first).toEqual({ id: 'one', text: 'Hi' });
    expect(attemptFor(first, 'Hi', () => 'two')).toBe(first);
    expect(attemptFor(first, 'Hi there', () => 'two')).toEqual({ id: 'two', text: 'Hi there' });
  });
});

describe('textAfterSend', () => {
  it('clears what was sent and keeps what was typed since', () => {
    expect(textAfterSend(' Hi ', 'Hi')).toBe('');
    expect(textAfterSend('Hi and more', 'Hi')).toBe('and more');
    expect(textAfterSend('Something else', 'Hi')).toBe('Something else');
  });
});

describe('arrivals', () => {
  it('is the replies that were being written and now are not', () => {
    const before = joinThread([yours('b'), reply('a', 'done', 'Old'), yours('a')], sentMs);
    const after = joinThread([reply('b', 'done', 'New'), yours('b'), reply('a', 'done', 'Old'), yours('a')], sentMs);
    expect(arrivals(before, after)).toEqual([{ key: 'reply-b', messageId: 'b', kind: 'reply', text: 'New' }]);
    expect(arrivals(after, after)).toEqual([]);
    expect(arrivals([], after)).toEqual([]);
  });

  it('includes one that failed', () => {
    const before = joinThread([yours('a')], sentMs);
    expect(arrivals(before, joinThread([reply('a', 'failed'), yours('a')], sentMs))).toMatchObject([{ kind: 'failed' }]);
  });
});

describe('hasSafetyReply', () => {
  const safe = (to: string, safety: CoachMessage['safety']): CoachMessage => ({ ...reply(to, 'done', 'Fixed'), safety });
  const arrived = (rows: CoachMessage[]) => arrivals(joinThread([yours('b'), yours('a')], sentMs), joinThread(rows, sentMs));

  it('is true when a fixed safety reply has just arrived, whichever row it is', () => {
    for (const safety of ['eating_concern', 'self_harm'] as const) {
      const rows = [safe('b', safety), yours('b'), yours('a')];
      expect(hasSafetyReply(arrived(rows), rows)).toBe(true);
    }
  });

  it('is false for an ordinary reply, and for a safety reply from before', () => {
    const ordinary = [reply('b', 'done', 'New'), yours('b'), yours('a')];
    expect(hasSafetyReply(arrived(ordinary), ordinary)).toBe(false);
    const old = [reply('b', 'done', 'New'), yours('b'), safe('x', 'eating_concern'), yours('x'), yours('a')];
    expect(hasSafetyReply(arrived(old), old)).toBe(false);
  });
});

describe('uuidFrom', () => {
  it('makes a version 4 UUID the API accepts', () => {
    expect(uuidFrom(new Uint8Array(16))).toBe('00000000-0000-4000-8000-000000000000');
    expect(uuidFrom(new Uint8Array(16).fill(255))).toBe('ffffffff-ffff-4fff-bfff-ffffffffffff');
    const id = uuidFrom(Uint8Array.from({ length: 16 }, (_, index) => index * 11));
    expect(CoachRequestSchema.safeParse({ id, text: 'Hi', time_zone: 'America/New_York' }).success).toBe(true);
  });
});
