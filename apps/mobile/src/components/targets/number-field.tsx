import { StyleSheet, TextInput, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing, type ThemeColor } from '@/constants/theme';
import { useSelectOnFocus } from '@/hooks/use-select-on-focus';
import { useTheme } from '@/hooks/use-theme';

type Props = {
  label: string;
  /** What VoiceOver says, when the label alone is not clear, such as "Height, feet". */
  spokenLabel?: string;
  value: string;
  onChangeText: (text: string) => void;
  onFocus?: () => void;
  onBlur?: () => void;
  /** Offers a decimal point, for a weight or a height in cm. */
  decimal?: boolean;
  /** "backgroundSelected" when the field sits on a card. */
  fill?: ThemeColor;
  /** Selects what is there on focus, so typing replaces it. */
  selectTextOnFocus?: boolean;
};

/** A labelled number typed on the number pad. */
export function NumberField({
  label,
  spokenLabel = label,
  value,
  onChangeText,
  onFocus,
  onBlur,
  decimal = false,
  fill = 'backgroundElement',
  selectTextOnFocus = false,
}: Props) {
  const theme = useTheme();
  const whole = useSelectOnFocus(value);
  return (
    <View style={styles.field}>
      <ThemedText type="small" themeColor="textSecondary">
        {label}
      </ThemedText>
      <TextInput
        ref={whole.ref}
        style={[styles.input, { color: theme.text, backgroundColor: theme[fill] }]}
        value={value}
        onChangeText={(text) => {
          whole.cancel();
          onChangeText(text);
        }}
        // Re-read the field when it loses focus, so a missed change event can never save stale text.
        onEndEditing={(event) => onChangeText(event.nativeEvent.text)}
        onFocus={() => {
          onFocus?.();
          if (selectTextOnFocus) whole.select();
        }}
        onBlur={() => {
          whole.cancel();
          onBlur?.();
        }}
        keyboardType={decimal ? 'decimal-pad' : 'number-pad'}
        accessibilityLabel={spokenLabel}
        selectTextOnFocus={selectTextOnFocus}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  field: { flex: 1, gap: Spacing.one },
  input: { padding: Spacing.three, borderRadius: Radius.control, fontSize: 17, fontVariant: ['tabular-nums'] },
});
