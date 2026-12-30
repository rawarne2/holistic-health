import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import { Pressable, StyleSheet } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Radius, Spacing } from '@/constants/theme';
import { useLargeText } from '@/hooks/use-large-text';
import { useTheme } from '@/hooks/use-theme';

type Props = { icon: SymbolViewProps['name']; label: string; onPress: () => void };

/** One of a row of equal tiles: an icon over a short label. Two to a row at large text. Used for the ways to log food. */
export function ActionTile({ icon, label, onPress }: Props) {
  const theme = useTheme();
  const largeText = useLargeText();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [largeText ? styles.half : styles.wrap, pressed ? styles.pressed : null]}>
      <ThemedView type="backgroundElement" style={styles.tile}>
        <SymbolView name={icon} size={24} weight="medium" tintColor={theme.accent} />
        <ThemedText type="small" style={styles.label} numberOfLines={2}>
          {label}
        </ThemedText>
      </ThemedView>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1 },
  half: { flexGrow: 1, flexBasis: '45%' },
  tile: {
    flex: 1,
    alignItems: 'center',
    // Icons line up across the row even when one label wraps to two lines.
    justifyContent: 'flex-start',
    gap: Spacing.two,
    paddingVertical: Spacing.three,
    paddingHorizontal: Spacing.one,
    borderRadius: Radius.card,
    minHeight: 92,
  },
  label: { textAlign: 'center', fontSize: 13, lineHeight: 17 },
  pressed: { opacity: 0.7 },
});
