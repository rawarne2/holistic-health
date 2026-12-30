import { describe, expect, it } from '@jest/globals';
import { kgFromLb, weightChart, weightTrend } from '@hh/shared';

import { axisDay, changeText, chartLabel, limitsText, weightText } from './weight-text';

describe('weightText', () => {
  it('shows one decimal at most, in the unit', () => {
    expect(weightText(74.9788, 'lb')).toBe('165.3 lb');
    expect(weightText(72, 'kg')).toBe('72 kg');
  });
});

describe('changeText', () => {
  it.each([
    [kgFromLb(-1.2), 'lb', 'About 1 lb lower than 4 weeks ago'],
    [kgFromLb(2.6), 'lb', 'About 3 lb higher than 4 weeks ago'],
    [kgFromLb(0.4), 'lb', 'About the same as 4 weeks ago'],
    [kgFromLb(-0.4), 'lb', 'About the same as 4 weeks ago'],
    [-0.6, 'kg', 'About 0.5 kg lower than 4 weeks ago'],
    [0.2, 'kg', 'About the same as 4 weeks ago'],
  ] as const)('%d kg in %s: %s', (kg, unit, text) => {
    expect(changeText(kg, unit)).toBe(text);
  });
});

describe('limitsText', () => {
  it('names limits that can be saved', () => {
    expect(limitsText('kg')).toBe('Enter a weight from 35 to 300 kg.');
    expect(limitsText('lb')).toBe('Enter a weight from 78 to 661 lb.');
  });
});

describe('axisDay', () => {
  it('adds the year only when it is not this one', () => {
    expect(axisDay('2026-12-02', '2026-12-30')).toBe('Dec 2');
    expect(axisDay('2025-12-31', '2026-12-30')).toBe('Dec 31, 2025');
  });
});

describe('chartLabel', () => {
  const label = (entries: { day: string; weight_kg: number }[]) =>
    chartLabel(weightChart(weightTrend(entries), '2026-12-30', 'kg')!, 'kg', '2026-12-30');

  it('says in words what the chart shows', () => {
    expect(label([{ day: '2026-12-16', weight_kg: 70 }, { day: '2026-12-23', weight_kg: 72 }])).toBe(
      'Chart of your body weight, Dec 2 to Dec 30. 2 weights, from 70 to 72 kilograms. The trend goes from 70 to 71.3 kilograms.',
    );
  });

  it('is shorter for one weight', () => {
    expect(label([{ day: '2026-12-30', weight_kg: 70.5 }])).toBe('Chart of your body weight, Dec 2 to Dec 30. 1 weight, 70.5 kilograms.');
  });
});
