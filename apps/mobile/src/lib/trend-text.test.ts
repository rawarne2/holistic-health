import { describe, expect, it } from '@jest/globals';
import { exerciseChart, type ExerciseTrend, type FoodWeek, type SetValues } from '@hh/shared';

import { averagedOver, daysLoggedText, foodTrendLabel, setsText, tickText, trendCaption, trendLabel, valueText } from './trend-text';

const TODAY = '2026-12-30';
const trend = (over: Partial<ExerciseTrend>): ExerciseTrend => ({ measure: 'weight', unit: 'lb', note: null, points: [], ...over });
const set = (over: Partial<SetValues>): SetValues => ({
  reps: null, weight: null, weight_unit: 'lb', seconds: null, distance: null, distance_unit: 'mi', is_warmup: false, ...over,
});

describe('valueText and tickText', () => {
  it.each([
    [trend({}), 155, '155 lb', '155'],
    [trend({}), 1005, '1,005 lb', '1,005'],
    [trend({ unit: 'kg' }), 62.5, '62.5 kg', '62.5'],
    [trend({ measure: 'reps', unit: null }), 1, '1 rep', '1'],
    [trend({ measure: 'reps', unit: null }), 12, '12 reps', '12'],
    [trend({ measure: 'seconds', unit: null }), 45, '45 sec', '0:45'],
    [trend({ measure: 'seconds', unit: null }), 3600, '1:00:00', '1:00:00'],
    [trend({ measure: 'distance', unit: 'mi' }), 3.11, '3.11 mi', '3.11'],
  ])('%j %d', (of, value, text, tick) => {
    expect(valueText(of, value)).toBe(text);
    expect(tickText(of.measure, value)).toBe(tick);
  });
});

describe('trendCaption', () => {
  it('says what is plotted, and what is not', () => {
    expect(trendCaption(trend({}))).toBe('Each dot is the heaviest set of a workout, however many reps it had. Warm-ups are left out.');
    expect(trendCaption(trend({ measure: 'reps', note: 'added_weight' }))).toBe(
      'Each dot is the most reps in one set of a workout. Warm-ups are left out. Added weight is not in the chart, only in the list below.',
    );
    expect(trendCaption(trend({ measure: 'distance', note: 'no_distance' }))).toContain('Workouts without a distance are only in the list below.');
  });
});

describe('trendLabel', () => {
  const label = (of: ExerciseTrend) => trendLabel('Bench press', of, exerciseChart(of, TODAY)!, TODAY);

  it('says in words what the chart shows', () => {
    const points = [{ day: '2026-10-05', value: 135 }, { day: '2026-11-02', value: 160 }, { day: '2026-12-28', value: 155 }];
    expect(label(trend({ points }))).toBe(
      'Chart of Bench press, Oct 5 to Dec 30. 3 workouts, from 135 to 160 pounds. The first was 135 pounds, the latest 155 pounds.',
    );
  });

  it('is shorter for one workout, and reads times as words', () => {
    expect(label(trend({ measure: 'seconds', unit: null, points: [{ day: '2026-12-28', value: 90 }] }))).toBe(
      'Chart of Bench press, Dec 2 to Dec 30. 1 workout, 1 minute 30 seconds.',
    );
  });

  it('only counts what the chart shows', () => {
    const points = [{ day: '2025-12-30', value: 300 }, { day: '2026-12-01', value: 5 }, { day: '2026-12-28', value: 5 }];
    expect(label(trend({ measure: 'reps', unit: null, points }))).toBe('Chart of Bench press, Dec 1 to Dec 30. 2 workouts, 5 reps each time.');
  });
});

describe('setsText', () => {
  it('lists the working sets, and the warm-ups apart', () => {
    const sets = [set({ weight: 95, reps: 10, is_warmup: true }), set({ weight: 155, reps: 5 }), set({ weight: 155, reps: 4 }), set({})];
    expect(setsText('weight_reps', sets)).toEqual({ working: '155 lb × 5, 155 lb × 4', warmUps: '95 lb × 10' });
    expect(setsText('hold', [set({ seconds: 60 })])).toEqual({ working: '1:00', warmUps: '' });
  });
});

const week = (start: string, end: string, daysLogged: number, kcal: number | null, target: number | null = 2350): FoodWeek => ({
  start,
  end,
  daysLogged,
  average: kcal === null ? null : { kcal, protein_g: 110 },
  target: kcal === null || target === null ? null : { kcal: target, protein_g: 150 },
});

describe('food weeks in words', () => {
  const weeks = [week('2026-12-07', '2026-12-13', 7, 2300), week('2026-12-14', '2026-12-20', 1, null), week('2026-12-21', '2026-12-27', 5, 2044)];

  it('counts the days', () => {
    expect([0, 1, 5].map(daysLoggedText)).toEqual(['No days logged', '1 day logged', '5 days logged']);
    expect(averagedOver(weeks)).toBe('5 to 7');
    expect(averagedOver(weeks.slice(1))).toBe('5');
  });

  it('reads the chart, with the real numbers and no judgment', () => {
    expect(foodTrendLabel(weeks, 'kcal')).toBe(
      'Chart of your average calories a day over 3 weeks, Dec 7 to Dec 27. 2 weeks have enough days logged, from 2,044 to 2,300. The latest is 2,044, with a target of 2,350.',
    );
    expect(foodTrendLabel([weeks[0]!, week('2026-12-14', '2026-12-20', 3, 2300, null)], 'protein_g')).toBe(
      'Chart of your average grams of protein a day over 2 weeks, Dec 7 to Dec 20. 2 weeks have enough days logged, 110 each week. The latest is 110.',
    );
  });
});
