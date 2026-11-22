import { Pressable, StyleSheet } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';

type Props = {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  /** "primary" is the main action on a screen; "secondary" is quieter. */
  kind?: 'primary' | 'secondary';
};

export function Button({ label, onPress, disabled = false, kind = 'primary' }: Props) {
  const primary = kind === 'primary';
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={disabled ? styles.disabled : null}>
      <ThemedView type={primary ? 'accent' : 'backgroundElement'} style={styles.button}>
        <ThemedText type="smallBold" themeColor={primary ? 'onAccent' : undefined}>
          {label}
        </ThemedText>
      </ThemedView>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: { padding: Spacing.three, borderRadius: Spacing.three, alignItems: 'center' },
  disabled: { opacity: 0.5 },
});
