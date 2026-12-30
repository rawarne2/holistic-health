import { describe, expect, it } from '@jest/globals';

import { awakeHours, earlierGap } from './earlier-logic';

/** Local times, so the tests hold in any time zone. December 30, 2026 is a Wednesday. */
const at = (day: number, hour: number, minute = 0) => new Date(2026, 11, day, hour, minute);
const ask = (previous: Date | null, saved: Date, extra: { now?: Date; askedTo?: Date } = {}) =>
  earlierGap({
    previous: previous?.toISOString() ?? null,
    saved,
    now: extra.now ?? saved,
    askedTo: extra.askedTo?.toISOString() ?? null,
  });

describe('awakeHours', () => {
  it('counts only 8 am to 10 pm', () => {
    expect(awakeHours(at(30, 12), at(30, 15, 30))).toBe(3.5);
    expect(awakeHours(at(29, 19), at(30, 8))).toBe(3);
    expect(awakeHours(at(29, 23), at(30, 6))).toBe(0);
    expect(awakeHours(at(28, 21), at(30, 9))).toBe(16);
  });
});

describe('earlierGap', () => {
  it.each([
    ['breakfast to lunch', at(30, 8), at(30, 12, 45)],
    ['lunch to dinner', at(30, 12, 30), at(30, 19)],
    ['dinner to breakfast', at(29, 19), at(30, 8, 30)],
    ['dinner to a late first meal', at(29, 20), at(30, 12)],
  ])('does not ask from %s', (_, previous, saved) => {
    expect(ask(previous, saved)).toBeNull();
  });

  it('asks from breakfast to dinner, with a time in the middle', () => {
    expect(ask(at(30, 8, 10), at(30, 18, 30))).toEqual({ suggested: at(30, 13, 15) });
  });

  it('asks after a day with nothing, with a time in the longer free stretch', () => {
    // 12:30 to 10 pm yesterday is longer than 8 am to noon today.
    expect(ask(at(29, 12, 30), at(30, 12))).toEqual({ suggested: at(29, 17, 15) });
    // From dinner on, today's morning is longer than what was left of yesterday.
    expect(ask(at(29, 19), at(30, 13))).toEqual({ suggested: at(30, 10, 30) });
  });

  it('looks no further back than yesterday for the time', () => {
    expect(ask(at(20, 12), at(30, 9))).toEqual({ suggested: at(29, 15) });
  });

  it('never suggests a time before the last entry or after the new one', () => {
    const gap = ask(at(30, 9, 50), at(30, 17));
    expect(gap!.suggested > at(30, 9, 50) && gap!.suggested < at(30, 17)).toBe(true);
  });

  it('does not ask for the first entry ever', () => {
    expect(ask(null, at(30, 18))).toBeNull();
  });

  it('does not ask when an earlier meal is being filled in', () => {
    expect(ask(at(30, 8), at(30, 16), { now: at(30, 21) })).toBeNull();
    expect(ask(at(30, 8), at(30, 18), { now: at(30, 19) })).not.toBeNull();
  });

  it('asks once a gap', () => {
    const askedTo = at(30, 18, 30);
    // The same gap again, after the new entry was deleted and logged once more.
    expect(ask(at(30, 8, 10), at(30, 18, 45), { askedTo })).toBeNull();
    // The next gap starts at or after the entry that ended the last one.
    expect(ask(at(30, 18, 30), at(31, 18), { askedTo })).not.toBeNull();
  });
});
