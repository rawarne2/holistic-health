import { describe, expect, it } from '@jest/globals';

import { dayKey, dayRange } from './day';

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
