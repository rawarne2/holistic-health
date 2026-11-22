import { Pressable, StyleSheet } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';

type Props = {
  label: string;
  selected: boolean;
  onPress: () => void;
  /** 'tab' when the chips switch between views (put them in a View with accessibilityRole="tablist"). */
  role?: 'button' | 'tab';
};

/** A small pill you tap to choose one option from a row. */
export function Chip({ label, selected, onPress, role = 'button' }: Props) {
  return (
    <Pressable accessibilityRole={role} accessibilityState={{ selected }} onPress={onPress}>
      <ThemedView type={selected ? 'accent' : 'backgroundElement'} style={styles.chip}>
        <ThemedText type={selected ? 'smallBold' : 'small'} themeColor={selected ? 'onAccent' : undefined}>
          {label}
        </ThemedText>
      </ThemedView>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  chip: { paddingVertical: Spacing.two, paddingHorizontal: Spacing.three, borderRadius: Spacing.four },
});
