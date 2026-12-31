import { displayName } from '@/lib/exercise-name';

/**
 * Equipment filters for exercise search. The library stores one equipment value per exercise ("dumbbell",
 * "leverage machine", ...); the app groups those into a short list of kinds a person would pick from.
 */

export type EquipmentKindId = 'dumbbell' | 'barbell' | 'kettlebell' | 'machine' | 'cable' | 'band' | 'weighted' | 'ball' | 'other';

export const EQUIPMENT_KINDS: readonly { id: EquipmentKindId; label: string; values: readonly string[] }[] = [
  { id: 'dumbbell', label: 'Dumbbell', values: ['dumbbell'] },
  { id: 'barbell', label: 'Barbell', values: ['barbell', 'ez barbell', 'olympic barbell', 'trap bar'] },
  { id: 'kettlebell', label: 'Kettlebell', values: ['kettlebell'] },
  {
    id: 'machine',
    label: 'Machine',
    values: [
      'leverage machine',
      'smith machine',
      'sled machine',
      'assisted',
      'stepmill machine',
      'skierg machine',
      'stationary bike',
      'elliptical machine',
      'upper body ergometer',
    ],
  },
  { id: 'cable', label: 'Cable', values: ['cable', 'rope'] },
  { id: 'band', label: 'Band', values: ['band', 'resistance band'] },
  { id: 'weighted', label: 'Weighted vest or belt', values: ['weighted'] },
  { id: 'ball', label: 'Ball', values: ['stability ball', 'medicine ball', 'bosu ball'] },
  { id: 'other', label: 'Other', values: ['roller', 'wheel roller', 'tire', 'hammer'] },
];

const BODYWEIGHT = 'body weight';

/** A library value as a person would say it. */
export function equipmentLabel(value: string): string {
  if (value === BODYWEIGHT) return 'Bodyweight';
  if (value === 'weighted') return 'Weighted vest or belt';
  if (value === 'assisted') return 'Assisted machine';
  return displayName(value);
}

/** Any equipment, bodyweight only, or exercises that use equipment (optionally one kind of it). */
export type EquipmentFilter = { scope: 'any' | 'bodyweight' | 'equipment'; kind: EquipmentKindId | null };

export const NO_EQUIPMENT_FILTER: EquipmentFilter = { scope: 'any', kind: null };

/** The library values a filter allows, or null for no filter. */
export function equipmentValues(filter: EquipmentFilter): string[] | null {
  if (filter.scope === 'any') return null;
  if (filter.scope === 'bodyweight') return [BODYWEIGHT];
  const kinds = filter.kind ? EQUIPMENT_KINDS.filter((kind) => kind.id === filter.kind) : EQUIPMENT_KINDS;
  return kinds.flatMap((kind) => [...kind.values]);
}
