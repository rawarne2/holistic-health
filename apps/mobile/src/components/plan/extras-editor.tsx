import { RACE_PLAN_LIMITS, RUN_KINDS, runTitle, type SessionKind } from '@hh/shared';
import { StyleSheet, TextInput, View } from 'react-native';

import { Chip } from '@/components/chip';
import { NumberField } from '@/components/targets/number-field';
import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import type { ExtrasForm } from '@/lib/plan-form';

type Props = { kind: SessionKind; extras: ExtrasForm; onChange: (change: Partial<ExtrasForm>) => void };

/** What a session of a dated plan has besides its name and distance: for a run how long and how hard, and for any a time and a note. */
export function ExtrasEditor({ kind, extras, onChange }: Props) {
  const theme = useTheme();
  const number = (field: 'minutes' | 'effortFrom' | 'effortTo', label: string) => (
    <NumberField
      label={label}
      value={extras[field]}
      onChangeText={(text) => (text === extras[field] ? undefined : onChange({ [field]: text }))}
      fill="backgroundSelected"
      selectTextOnFocus
    />
  );
  const words = (field: 'steps' | 'note' | 'startTime', label: string, placeholder: string, most: number) => (
    <View style={styles.group}>
      <ThemedText type="small" themeColor="textSecondary">
        {label}
      </ThemedText>
      <TextInput
        style={[styles.input, { color: theme.text, backgroundColor: theme.backgroundSelected }]}
        value={extras[field]}
        onChangeText={(text) => onChange({ [field]: text })}
        placeholder={placeholder}
        placeholderTextColor={theme.textSecondary}
        accessibilityLabel={label}
        maxLength={most}
        multiline={field !== 'startTime'}
      />
    </View>
  );
  return (
    <>
      {kind === 'run' ? (
        <>
          <View style={styles.chips}>
            {RUN_KINDS.map((run) => (
              <Chip
                key={run}
                label={run === 'other' ? 'Other' : runTitle(run, null)}
                selected={extras.runKind === run}
                // Optional: tapping the chosen one again clears it.
                onPress={() => onChange({ runKind: extras.runKind === run ? null : run })}
              />
            ))}
          </View>
          <View style={styles.row}>{number('minutes', 'Minutes, instead of a distance')}</View>
          <View style={styles.row}>
            {number('effortFrom', 'Effort from')}
            {number('effortTo', 'Effort to')}
          </View>
          {words('steps', 'Steps', 'e.g. 1 mi easy, 3 x 5 min hard', RACE_PLAN_LIMITS.steps)}
        </>
      ) : null}
      {words('startTime', 'Start time', 'e.g. 6:30 AM', 10)}
      {words('note', 'Note', '', RACE_PLAN_LIMITS.note)}
    </>
  );
}

const styles = StyleSheet.create({
  group: { gap: Spacing.one },
  row: { flexDirection: 'row', alignItems: 'flex-end', gap: Spacing.three },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  input: { padding: Spacing.three, borderRadius: Radius.control, fontSize: 17 },
});
