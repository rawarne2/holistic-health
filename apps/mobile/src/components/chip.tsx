import { Pressable, StyleSheet } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

type Props = {
  label: string;
  /** What VoiceOver says, when the label alone is not clear, such as "Effort 7 of 10". */
  spokenLabel?: string;
  selected: boolean;
  onPress: () => void;
  /** 'tab' when the chips switch between views (put them in a View with accessibilityRole="tablist"). */
  role?: 'button' | 'tab';
};

/** Makes the 38pt pill 44pt to the finger, without reaching into a row of chips above or below. */
const HIT_SLOP = { top: 3, bottom: 3 };

/** A small pill you tap to choose one option from a row. */
export function Chip({ label, spokenLabel, selected, onPress, role = 'button' }: Props) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole={role}
      accessibilityLabel={spokenLabel}
      accessibilityState={{ selected }}
      hitSlop={HIT_SLOP}
      onPress={onPress}
      style={({ pressed }) => (pressed ? styles.pressed : null)}>
      {/* The outline keeps an unselected chip visible on a white card as well as on the grey page. */}
      <ThemedView
        type={selected ? 'accent' : 'backgroundElement'}
        style={[styles.chip, { borderColor: selected ? theme.accent : theme.separator }]}>
        <ThemedText type={selected ? 'smallBold' : 'small'} themeColor={selected ? 'onAccent' : undefined}>
          {label}
        </ThemedText>
      </ThemedView>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  chip: { paddingVertical: Spacing.two, paddingHorizontal: Spacing.three, borderRadius: Radius.pill, borderWidth: 1 },
  pressed: { opacity: 0.7 },
});
