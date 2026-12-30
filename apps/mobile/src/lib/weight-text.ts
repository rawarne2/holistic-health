import { WEIGHT_LIMITS_KG, lbFromKg, weightIn, type WeightChart, type WeightUnit } from '@hh/shared';

import { dayFromKey } from '@/lib/day';
import type { Units } from '@/lib/targets';

export const weightUnit = (units: Units): WeightUnit => (units === 'imperial' ? 'lb' : 'kg');

export const UNIT_WORDS: Record<WeightUnit, string> = { lb: 'pounds', kg: 'kilograms' };

/** "165.3 lb" */
export const weightText = (kg: number, unit: WeightUnit): string => `${weightIn(kg, unit)} ${unit}`;

/** A smaller change than this is not worth a number. */
const CHANGE_STEP: Record<WeightUnit, number> = { lb: 1, kg: 0.5 };

/** The change in the trend, the same words up or down: neither is better. */
export function changeText(kg: number, unit: WeightUnit): string {
  const change = unit === 'lb' ? lbFromKg(kg) : kg;
  const amount = Math.round(Math.abs(change) / CHANGE_STEP[unit]) * CHANGE_STEP[unit];
  if (amount === 0) return 'About the same as 4 weeks ago';
  return `About ${amount} ${unit} ${change < 0 ? 'lower' : 'higher'} than 4 weeks ago`;
}

/** What to enter instead of a weight outside the limits, in whole numbers inside them. */
export function limitsText(unit: WeightUnit): string {
  const { least, most } = WEIGHT_LIMITS_KG;
  const [from, to] = unit === 'lb' ? [Math.ceil(lbFromKg(least)), Math.floor(lbFromKg(most))] : [least, most];
  return `Enter a weight from ${from} to ${to} ${unit}.`;
}

/** "Dec 2", or "Dec 31, 2025" when the year is not today's. */
export function axisDay(day: string, today: string): string {
  return dayFromKey(day).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    ...(day.slice(0, 4) === today.slice(0, 4) ? {} : { year: 'numeric' }),
  });
}

/** The chart in words, for VoiceOver. */
export function chartLabel({ from, to, ticks, dots, line }: WeightChart, unit: WeightUnit, today: string): string {
  const low = ticks[0] ?? 0;
  const high = ticks.at(-1) ?? 0;
  const value = (y: number) => Math.round((low + y * (high - low)) * 10) / 10;
  const weights = dots.map((dot) => value(dot.y));
  const title = `Chart of your body weight, ${axisDay(from, today)} to ${axisDay(to, today)}.`;
  if (weights.length === 1) return `${title} 1 weight, ${weights[0]} ${UNIT_WORDS[unit]}.`;
  return [
    title,
    `${weights.length} weights, from ${Math.min(...weights)} to ${Math.max(...weights)} ${UNIT_WORDS[unit]}.`,
    `The trend goes from ${value(line[0]?.y ?? 0)} to ${value(line.at(-1)?.y ?? 0)} ${UNIT_WORDS[unit]}.`,
  ].join(' ');
}
