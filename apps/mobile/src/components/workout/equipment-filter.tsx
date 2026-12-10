import { ScrollView, StyleSheet, View } from 'react-native';

import { Chip } from '@/components/chip';
import { Spacing } from '@/constants/theme';
import { EQUIPMENT_KINDS, type EquipmentFilter } from '@/lib/equipment';

const SCOPES = [
  { scope: 'any', label: 'Any' },
  { scope: 'bodyweight', label: 'Bodyweight' },
  { scope: 'equipment', label: 'With equipment' },
] as const;

type Props = { value: EquipmentFilter; onChange: (filter: EquipmentFilter) => void };

/**
 * Narrows exercise search: any, bodyweight, or with equipment. Picking "With equipment" shows a second
 * row of kinds (dumbbell, barbell, machine, ...); tapping the picked kind again clears it.
 */
export function EquipmentFilterBar({ value, onChange }: Props) {
  return (
    <View style={styles.wrap}>
      <View style={styles.row} accessibilityRole="tablist" accessibilityLabel="Equipment">
        {SCOPES.map(({ scope, label }) => (
          <Chip key={scope} label={label} role="tab" selected={value.scope === scope} onPress={() => onChange({ scope, kind: null })} />
        ))}
      </View>
      {value.scope === 'equipment' ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row} keyboardShouldPersistTaps="handled">
          {EQUIPMENT_KINDS.map((kind) => (
            <Chip
              key={kind.id}
              label={kind.label}
              selected={value.kind === kind.id}
              onPress={() => onChange({ scope: 'equipment', kind: value.kind === kind.id ? null : kind.id })}
            />
          ))}
        </ScrollView>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: Spacing.two },
  row: { flexDirection: 'row', gap: Spacing.two },
});
