import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing, type ThemeColor } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

type Props = {
  label: string;
  /** What VoiceOver says when the label alone is unclear, e.g. "Start Push day". */
  accessibilityLabel?: string;
  onPress: () => void;
  disabled?: boolean;
  /**
   * "primary" is the one main action on a screen; "secondary" is a quieter action;
   * "destructive" throws work away (red text, no fill); "energy" starts or resumes a workout (orange).
   */
  kind?: 'primary' | 'secondary' | 'destructive' | 'energy';
  /** An SF Symbol shown before the label, e.g. "plus". */
  icon?: SymbolViewProps['name'];
};

const LOOK: Record<NonNullable<Props['kind']>, { fill: ThemeColor | null; text: ThemeColor }> = {
  primary: { fill: 'accent', text: 'onAccent' },
  secondary: { fill: 'accentSoft', text: 'accent' },
  destructive: { fill: null, text: 'danger' },
  energy: { fill: 'energy', text: 'onEnergy' },
};

export function Button({ label, accessibilityLabel = label, onPress, disabled = false, kind = 'primary', icon }: Props) {
  const theme = useTheme();
  const look = LOOK[kind];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [disabled ? styles.disabled : pressed ? styles.pressed : null]}>
      <View style={[styles.button, look.fill ? { backgroundColor: theme[look.fill] } : null]}>
        {icon ? <SymbolView name={icon} size={18} weight="semibold" tintColor={theme[look.text]} /> : null}
        <ThemedText type="smallBold" themeColor={look.text} style={styles.label}>
          {label}
        </ThemedText>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: 50,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
    borderRadius: Radius.control,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.two,
  },
  label: { fontSize: 16, textAlign: 'center' },
  pressed: { opacity: 0.7 },
  disabled: { opacity: 0.4 },
});
