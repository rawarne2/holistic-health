import { describe, expect, it } from '@jest/globals';

import {
  addDays,
  atClockTime,
  clampToToday,
  dayFromKey,
  dayKey,
  dayName,
  dayRange,
  dayLine,
  dayTitle,
  isSameDay,
  isToday,
  pastWorkoutStart,
  trayPastDay,
  trayWhen,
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
    expect(dayTitle(new Date(2026, 11, 8, 12), now)).toBe('Dec 8');
  });

  it('adds the year for a day in another year', () => {
    expect(dayTitle(new Date(2025, 11, 8, 12), now)).toBe('Dec 8, 2025');
  });

  it('says Yesterday across a year boundary', () => {
    expect(dayTitle(new Date(2025, 11, 31, 20), new Date(2026, 0, 1, 8))).toBe('Yesterday');
  });
});

describe('dayLine', () => {
  const now = new Date(2026, 11, 10, 15);

  it('gives the full date under Today and Yesterday', () => {
    expect(dayLine(new Date(2026, 11, 10, 6), now)).toBe('Thursday, December 10');
    expect(dayLine(new Date(2026, 11, 9, 23), now)).toBe('Wednesday, December 9');
  });

  it('gives only the weekday when the title is already the date', () => {
    expect(dayLine(new Date(2026, 11, 8, 12), now)).toBe('Tuesday');
    expect(dayLine(new Date(2025, 11, 8, 12), now)).toBe('Monday');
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

describe('atClockTime', () => {
  it("puts now's hours and minutes on the given day, seconds zeroed", () => {
    const at = atClockTime(new Date(2026, 11, 8, 12), new Date(2026, 11, 15, 19, 42, 37, 500));
    expect(at).toEqual(new Date(2026, 11, 8, 19, 42));
  });

  it('ignores the time the day Date carries', () => {
    expect(atClockTime(new Date(2026, 11, 8, 23, 59), new Date(2026, 11, 15, 0, 5))).toEqual(new Date(2026, 11, 8, 0, 5));
  });

  it('keeps the calendar day across a DST change', () => {
    // Jest pins TZ to America/New_York: clocks go forward on 2026-03-08 and back on 2026-11-01.
    expect(new Date(2026, 0, 15).getTimezoneOffset()).not.toBe(new Date(2026, 6, 15).getTimezoneOffset());

    // From a day in winter time to a summer-time day, the wall clock is kept, not the elapsed hours.
    const summer = atClockTime(dayFromKey('2026-07-04'), new Date(2026, 11, 15, 9, 30));
    expect([dayKey(summer), summer.getHours(), summer.getMinutes()]).toEqual(['2026-07-04', 9, 30]);

    // 2:30 does not exist on Mar 8; the result still falls on Mar 8 (3:30, an hour on).
    const forward = atClockTime(dayFromKey('2026-03-08'), new Date(2026, 2, 10, 2, 30));
    expect(dayKey(forward)).toBe('2026-03-08');
    expect(forward.getHours()).toBe(3);

    // 1:30 happens twice on Nov 1; either way it is Nov 1 at 1:30.
    const back = atClockTime(dayFromKey('2026-11-01'), new Date(2026, 10, 3, 1, 30));
    expect([dayKey(back), back.getHours(), back.getMinutes()]).toEqual(['2026-11-01', 1, 30]);
  });
});

describe('pastWorkoutStart', () => {
  const HOUR = 60 * 60_000;

  it("starts an hour before now's clock time on that day", () => {
    const now = new Date(2026, 11, 15, 18, 20, 45);
    expect(pastWorkoutStart(dayFromKey('2026-12-08'), now)).toEqual(new Date(2026, 11, 8, 17, 20));
  });

  it('stays on that day when the clock time is in its first hour', () => {
    const now = new Date(2026, 11, 15, 0, 30);
    expect(pastWorkoutStart(dayFromKey('2026-12-08'), now)).toEqual(new Date(2026, 11, 8, 0, 0));
  });

  it('on today, ends by now', () => {
    const now = new Date(2026, 11, 15, 18, 20);
    const start = pastWorkoutStart(dayFromKey('2026-12-15'), now);
    expect(start).toEqual(new Date(2026, 11, 15, 17, 20));
    expect(start.getTime() + HOUR).toBeLessThanOrEqual(now.getTime());
  });

  it('never starts in the future, even in the first hour of today or on a later day', () => {
    const early = new Date(2026, 11, 15, 0, 30);
    expect(pastWorkoutStart(dayFromKey('2026-12-15'), early).getTime()).toBeLessThanOrEqual(early.getTime() - HOUR);
    const now = new Date(2026, 11, 15, 18, 20);
    expect(pastWorkoutStart(dayFromKey('2026-12-20'), now).getTime()).toBeLessThanOrEqual(now.getTime() - HOUR);
  });

  it('is an elapsed hour before the clock time on a DST day', () => {
    // On Mar 8 (New York) 3:30 is summer time; an hour earlier is 1:30 winter time.
    const start = pastWorkoutStart(dayFromKey('2026-03-08'), new Date(2026, 2, 10, 3, 30));
    expect(dayKey(start)).toBe('2026-03-08');
    expect(start.getHours()).toBe(1);
    expect(atClockTime(dayFromKey('2026-03-08'), new Date(2026, 2, 10, 3, 30)).getTime() - start.getTime()).toBe(HOUR);
  });
});

describe('trayWhen', () => {
  const now = new Date(2026, 11, 15, 19, 30);

  it('says the day for a past day and the time for today', () => {
    expect(trayWhen(null, now)).toBeNull();
    expect(trayWhen(new Date(2026, 11, 8, 19, 42).toISOString(), now)).toBe('Tue, Dec 8');
    // Newer versions of Intl put a narrow space before PM.
    expect(trayWhen(new Date(2026, 11, 15, 13, 15).toISOString(), now)).toMatch(/^today, 1:15\sPM$/);
  });
});

describe('trayPastDay', () => {
  const now = new Date(2026, 11, 15, 9, 30);

  it('is null when the tray has no time (it logs at now)', () => {
    expect(trayPastDay(null, now)).toBeNull();
  });

  it('is the time when it falls before today began', () => {
    const eatenAt = new Date(2026, 11, 8, 19, 42).toISOString();
    expect(trayPastDay(eatenAt, now)).toEqual(new Date(2026, 11, 8, 19, 42));
    const lateYesterday = new Date(2026, 11, 14, 23, 59).toISOString();
    expect(trayPastDay(lateYesterday, now)).toEqual(new Date(2026, 11, 14, 23, 59));
  });

  it('is null for a time earlier today', () => {
    expect(trayPastDay(new Date(2026, 11, 15, 0, 0).toISOString(), now)).toBeNull();
    expect(trayPastDay(new Date(2026, 11, 15, 7, 0).toISOString(), now)).toBeNull();
  });
});
