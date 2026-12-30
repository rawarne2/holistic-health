import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import { Pressable, StyleSheet } from 'react-native';

import { Spacing, type ThemeColor } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

type Props = {
  icon: SymbolViewProps['name'];
  /** What the button does, for VoiceOver, e.g. "Remove set 2". */
  label: string;
  onPress: () => void;
  disabled?: boolean;
  color?: ThemeColor;
  /** For a button that is on or off, such as a heart: which it is, for VoiceOver. */
  selected?: boolean;
};

/** A small icon-only button, such as the trash can that removes a set. */
export function IconButton({ icon, label, onPress, disabled = false, color = 'textSecondary', selected }: Props) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled, selected }}
      disabled={disabled}
      hitSlop={Spacing.two}
      onPress={onPress}
      style={({ pressed }) => [styles.button, disabled ? styles.disabled : pressed ? styles.pressed : null]}>
      <SymbolView name={icon} size={18} weight="medium" tintColor={theme[color]} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: 0.5 },
  disabled: { opacity: 0.3 },
});
