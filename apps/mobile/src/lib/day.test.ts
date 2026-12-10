import { describe, expect, it } from '@jest/globals';

import {
  addDays,
  clampToToday,
  dayFromKey,
  dayKey,
  dayName,
  dayRange,
  dayTitle,
  isSameDay,
  isToday,
} from './day';

describe('dayRange', () => {
  it('covers the whole local day, from midnight to the next midnight', () => {
    const { start, end } = dayRange(new Date(2026, 10, 17, 14, 30));
    expect(new Date(start)).toEqual(new Date(2026, 10, 17));
    expect(new Date(end)).toEqual(new Date(2026, 10, 18));
  });

  it('puts 23:30 and 00:10 the next morning in different days', () => {
    const late = dayRange(new Date(2026, 10, 17, 23, 30));
    const early = dayRange(new Date(2026, 10, 18, 0, 10));
    expect(late.end).toBe(early.start);
  });

  it('rolls over the end of a month', () => {
    expect(new Date(dayRange(new Date(2026, 10, 30, 9)).end)).toEqual(new Date(2026, 11, 1));
  });
});

describe('dayKey', () => {
  it('formats the local date with leading zeros', () => {
    expect(dayKey(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05');
  });
});

describe('addDays', () => {
  it('steps back across the end of a month', () => {
    expect(dayKey(addDays(new Date(2026, 11, 1, 9), -1))).toBe('2026-11-30');
    expect(dayKey(addDays(new Date(2026, 0, 1, 0, 5), -1))).toBe('2025-12-31');
  });

  it('keeps the calendar day when stepping across a DST change', () => {
    // The mobile Jest run pins TZ to America/New_York (jest.global-setup.js), where
    // clocks go back on 2026-11-01 and forward on 2026-03-08. Make sure the zone
    // really has DST, so this test cannot pass vacuously in a zone without it.
    expect(new Date(2026, 0, 15).getTimezoneOffset()).not.toBe(new Date(2026, 6, 15).getTimezoneOffset());

    // Mar 8 is 23 hours long: 24 hours back from 00:30 on Mar 9 lands on Mar 7.
    expect(dayKey(addDays(new Date(2026, 2, 9, 0, 30), -1))).toBe('2026-03-08');
    // Nov 1 is 25 hours long: 24 hours on from 00:30 on Nov 1 is still Nov 1.
    expect(dayKey(addDays(new Date(2026, 10, 1, 0, 30), 1))).toBe('2026-11-02');
    expect(dayKey(addDays(new Date(2026, 10, 2, 0, 30), -1))).toBe('2026-11-01');
    expect(dayKey(addDays(new Date(2026, 10, 1, 23, 30), -1))).toBe('2026-10-31');
    expect(dayKey(addDays(new Date(2026, 2, 7, 23, 30), 1))).toBe('2026-03-08');
    expect(dayKey(addDays(new Date(2026, 2, 8, 23, 30), 1))).toBe('2026-03-09');
  });

  it('steps many days at once', () => {
    expect(dayKey(addDays(new Date(2026, 11, 10, 8), -30))).toBe('2026-11-10');
  });
});

describe('isSameDay and isToday', () => {
  it('compares local calendar days, not instants', () => {
    expect(isSameDay(new Date(2026, 11, 8, 0, 1), new Date(2026, 11, 8, 23, 59))).toBe(true);
    expect(isSameDay(new Date(2026, 11, 8, 23, 59), new Date(2026, 11, 9, 0, 1))).toBe(false);
    expect(isSameDay(new Date(2026, 11, 8), new Date(2025, 11, 8))).toBe(false);
  });

  it('tells whether a date is today', () => {
    const now = new Date(2026, 11, 10, 15);
    expect(isToday(new Date(2026, 11, 10, 1), now)).toBe(true);
    expect(isToday(new Date(2026, 11, 9, 23), now)).toBe(false);
  });
});

describe('clampToToday', () => {
  const now = new Date(2026, 11, 10, 15);

  it('turns tomorrow into today', () => {
    expect(isSameDay(clampToToday(new Date(2026, 11, 11, 9), now), now)).toBe(true);
    expect(isSameDay(clampToToday(new Date(2027, 0, 1), now), now)).toBe(true);
  });

  it('leaves today and earlier days alone', () => {
    expect(dayKey(clampToToday(new Date(2026, 11, 10, 23), now))).toBe('2026-12-10');
    expect(dayKey(clampToToday(new Date(2026, 11, 8), now))).toBe('2026-12-08');
  });
});

describe('dayTitle', () => {
  const now = new Date(2026, 11, 10, 15);

  it('says Today and Yesterday', () => {
    expect(dayTitle(new Date(2026, 11, 10, 6), now)).toBe('Today');
    expect(dayTitle(new Date(2026, 11, 9, 23), now)).toBe('Yesterday');
  });

  it('names an earlier day this year without the year', () => {
    expect(dayTitle(new Date(2026, 11, 8, 12), now)).toBe('Tue, Dec 8');
  });

  it('adds the year for a day in another year', () => {
    expect(dayTitle(new Date(2025, 11, 8, 12), now)).toBe('Mon, Dec 8, 2025');
  });

  it('says Yesterday across a year boundary', () => {
    expect(dayTitle(new Date(2025, 11, 31, 20), new Date(2026, 0, 1, 8))).toBe('Yesterday');
  });
});

describe('dayName', () => {
  const now = new Date(2026, 11, 10, 15);

  it('names a day by its date, even today and yesterday', () => {
    expect(dayName(new Date(2026, 11, 10, 6), now)).toBe('Thu, Dec 10');
    expect(dayName(new Date(2026, 11, 9, 23), now)).toBe('Wed, Dec 9');
  });

  it('adds the year for a day in another year', () => {
    expect(dayName(new Date(2025, 11, 8, 12), now)).toBe('Mon, Dec 8, 2025');
  });
});

describe('dayFromKey', () => {
  it('reads back a key as the same local day', () => {
    for (const date of [new Date(2026, 11, 8, 0, 1), new Date(2026, 10, 1, 23, 30), new Date(2026, 0, 5)]) {
      const parsed = dayFromKey(dayKey(date));
      expect(isSameDay(parsed, date)).toBe(true);
    }
  });

  it('parses a key as a local date', () => {
    const parsed = dayFromKey('2026-12-08');
    expect([parsed.getFullYear(), parsed.getMonth(), parsed.getDate()]).toEqual([2026, 11, 8]);
  });

  it('throws on a malformed or impossible key', () => {
    for (const key of ['2026-13-01', '2026-02-30', '2026-00-10', '2026-12-8', '20261208', '', 'today', ' 2026-12-08']) {
      expect(() => dayFromKey(key)).toThrow();
    }
  });
});
