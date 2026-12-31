import { StyleSheet, View } from 'react-native';

import { Chip } from '@/components/chip';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';

const ROWS = [
  [1, 2, 3, 4, 5],
  [6, 7, 8, 9, 10],
];
const ENDS: Record<number, string> = { 1: ', very easy', 10: ', all out' };

type Props = { value: number | null; onChange: (effort: number) => void };

/** How hard a run was, 1 to 10. */
export function EffortPicker({ value, onChange }: Props) {
  return (
    <View style={styles.picker}>
      {ROWS.map((row) => (
        // Wraps, so the numbers stay on screen at large text.
        <View key={row[0]} style={styles.row}>
          {row.map((effort) => (
            <Chip
              key={effort}
              label={String(effort)}
              spokenLabel={`Effort ${effort} of 10${ENDS[effort] ?? ''}`}
              selected={value === effort}
              onPress={() => onChange(effort)}
            />
          ))}
        </View>
      ))}
      <ThemedText type="small" themeColor="textSecondary">
        1 is very easy, 10 is all out.
      </ThemedText>
    </View>
  );
}

const styles = StyleSheet.create({
  picker: { gap: Spacing.two },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
});
