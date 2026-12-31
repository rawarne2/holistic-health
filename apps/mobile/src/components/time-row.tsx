import { Pressable, StyleSheet } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

type Props = { label: string; value: string; open: boolean; onPress: () => void; divided?: boolean };

/** A row in a card of times: its name, and its value, which opens the wheel to change it. */
export function TimeRow({ label, value, open, onPress, divided = false }: Props) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${label}, ${value}`}
      accessibilityHint={open ? 'Closes the picker' : 'Opens a picker to change it'}
      accessibilityState={{ expanded: open }}
      onPress={onPress}
      style={[styles.row, divided ? [styles.divided, { borderTopColor: theme.separator }] : null]}>
      <ThemedText>{label}</ThemedText>
      <ThemedText type="smallBold" themeColor={open ? 'accent' : undefined} style={styles.value}>
        {value}
      </ThemedText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  // Wraps, so a large text size puts the value under its name.
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', alignContent: 'center', justifyContent: 'space-between', columnGap: Spacing.two, minHeight: 48, paddingVertical: Spacing.one },
  divided: { borderTopWidth: StyleSheet.hairlineWidth },
  value: { fontSize: 16 },
});
