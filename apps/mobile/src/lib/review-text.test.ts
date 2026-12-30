import { describe, expect, it } from '@jest/globals';

import { againstTarget, isReviewNew, weekTitle } from './review-text';

describe('weekTitle', () => {
  it('names the days, with the month again only when it changes', () => {
    expect(weekTitle('2026-12-21', '2026-12-27')).toBe('Dec 21 – 27');
    expect(weekTitle('2026-12-28', '2027-01-03')).toBe('Dec 28 – Jan 3');
  });
});

describe('againstTarget', () => {
  it('says how far the average is from the target, neutrally', () => {
    expect(againstTarget(2044, 2350, 'kcal')).toBe('306 kcal under your target of 2,350');
    expect(againstTarget(2400, 2350, 'kcal')).toBe('50 kcal over your target of 2,350');
    expect(againstTarget(160, 160, 'g')).toBe('right at your target of 160');
  });
});

describe('isReviewNew', () => {
  // The week of Monday, December 21 ends on Sunday the 27th.
  it.each([
    ['2026-12-27', null, true],
    ['2026-12-29', null, true],
    ['2026-12-30', null, false],
    ['2026-12-29', '2026-12-21', false],
    ['2026-12-29', '2026-12-14', true],
  ])('on %s after opening %s: %s', (today, seen, isNew) => {
    expect(isReviewNew(today, '2026-12-21', seen)).toBe(isNew);
  });
});
