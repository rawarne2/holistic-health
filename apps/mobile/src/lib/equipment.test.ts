import { describe, expect, it } from '@jest/globals';

import { EQUIPMENT_KINDS, equipmentLabel, equipmentValues } from './equipment';

describe('equipmentLabel', () => {
  it('says a library value as a person would', () => {
    expect(['barbell', 'smith machine', 'body weight', 'weighted', 'assisted'].map(equipmentLabel)).toEqual([
      'Barbell',
      'Smith machine',
      'Bodyweight',
      'Weighted vest or belt',
      'Assisted machine',
    ]);
  });
});

describe('equipmentValues', () => {
  it('sends no filter for Any', () => {
    expect(equipmentValues({ scope: 'any', kind: null })).toBeNull();
  });

  it('maps Bodyweight to the library value', () => {
    expect(equipmentValues({ scope: 'bodyweight', kind: null })).toEqual(['body weight']);
  });

  it('maps a kind to all of its library values', () => {
    expect(equipmentValues({ scope: 'equipment', kind: 'barbell' })).toEqual(['barbell', 'ez barbell', 'olympic barbell', 'trap bar']);
  });

  it('means every kind when With equipment has no kind picked, never bodyweight', () => {
    const all = equipmentValues({ scope: 'equipment', kind: null });
    expect(all).toContain('dumbbell');
    expect(all).toContain('weighted');
    expect(all).not.toContain('body weight');
    expect(all).toHaveLength(EQUIPMENT_KINDS.flatMap((kind) => kind.values).length);
  });

  it('puts each library value in one kind only', () => {
    const values = EQUIPMENT_KINDS.flatMap((kind) => kind.values);
    expect(new Set(values).size).toBe(values.length);
  });
});
