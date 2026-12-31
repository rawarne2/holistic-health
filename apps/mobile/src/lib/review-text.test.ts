import { describe, expect, it } from '@jest/globals';

import { againstTarget, isReviewNew, trainingLines, weekTitle } from './review-text';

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

describe('trainingLines', () => {
  it('has a line for workouts and one for runs, each only when there are any', () => {
    const none = { workouts: 0, minutes: 0, runs: 0, run_m: 0 };
    expect(trainingLines({ workouts: 1, minutes: 50, runs: 2, run_m: 12874.75 }, 'mi')).toEqual(['1 workout, 50 min', '2 runs, 8 mi']);
    expect(trainingLines({ ...none, runs: 1, run_m: 5000 }, 'km')).toEqual(['1 run, 5 km']);
    expect(trainingLines({ ...none, workouts: 3, minutes: 150 }, 'mi')).toEqual(['3 workouts, 150 min']);
    expect(trainingLines(none, 'mi')).toEqual(['No workouts or runs logged']);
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
