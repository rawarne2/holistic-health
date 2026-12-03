import { MUSCLE_GROUPS, muscleLabel, type MuscleGroupId, type MuscleId } from '@hh/shared';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';

const GROUPS = Object.keys(MUSCLE_GROUPS) as MuscleGroupId[];

type Props = {
  selected: readonly MuscleId[];
  onSelect: (id: MuscleId) => void;
  /** A muscle that cannot be picked, such as the main muscle in the secondary list, or a fifth secondary. */
  isDisabled?: (id: MuscleId) => boolean;
};

/**
 * The muscle list: each group, and, when expanded, that group's detailed muscles.
 * Either level can be picked.
 */
export function MusclePicker({ selected, onSelect, isDisabled }: Props) {
  const [open, setOpen] = useState<MuscleGroupId | null>(null);

  return (
    <View style={styles.list}>
      {GROUPS.map((group) => {
        const expanded = open === group;
        return (
          <View key={group} style={styles.group}>
            <View style={styles.groupRow}>
              <MuscleChoice
                id={group}
                selected={selected.includes(group)}
                disabled={isDisabled?.(group) ?? false}
                onPress={() => onSelect(group)}
              />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`${expanded ? 'Hide' : 'Show'} ${muscleLabel(group)} muscles`}
                onPress={() => setOpen(expanded ? null : group)}
                hitSlop={Spacing.two}>
                <ThemedText type="linkPrimary">{expanded ? 'Hide' : 'Muscles'}</ThemedText>
              </Pressable>
            </View>
            {expanded
              ? MUSCLE_GROUPS[group].map((id) => (
                  <MuscleChoice
                    key={id}
                    id={id}
                    selected={selected.includes(id)}
                    disabled={isDisabled?.(id) ?? false}
                    onPress={() => onSelect(id)}
                    inset
                  />
                ))
              : null}
          </View>
        );
      })}
    </View>
  );
}

function MuscleChoice({
  id,
  selected,
  disabled,
  onPress,
  inset = false,
}: {
  id: MuscleId;
  selected: boolean;
  disabled: boolean;
  onPress: () => void;
  inset?: boolean;
}) {
  const label = muscleLabel(id);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={[inset ? styles.inset : styles.choice, disabled ? styles.disabled : null]}>
      <ThemedView type={selected ? 'backgroundSelected' : 'backgroundElement'} style={styles.option}>
        <ThemedText type="smallBold">{label}</ThemedText>
      </ThemedView>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  list: { gap: Spacing.two },
  group: { gap: Spacing.two },
  groupRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  choice: { flex: 1 },
  inset: { marginLeft: Spacing.four },
  option: { padding: Spacing.three, borderRadius: Spacing.three },
  disabled: { opacity: 0.5 },
});
