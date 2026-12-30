import { StyleSheet, TextInput, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

type Props = {
  label: string;
  value: string;
  onChangeText: (text: string) => void;
  placeholder: string;
  numeric: boolean;
  flagged: boolean;
};

/** One field of the food form, under its label. */
export function FormField({ label, value, onChangeText, placeholder, numeric, flagged }: Props) {
  const theme = useTheme();
  return (
    <View style={styles.field}>
      <ThemedText type="small" themeColor={flagged ? 'energy' : 'textSecondary'}>
        {flagged ? `${label} · check the label` : label}
      </ThemedText>
      <TextInput
        style={[
          styles.input,
          { color: theme.text, backgroundColor: theme.backgroundElement },
          flagged ? { borderWidth: 1, borderColor: theme.energy } : null,
        ]}
        value={value}
        onChangeText={onChangeText}
        // Re-read the field when it loses focus, so a missed change event can never save stale text.
        onEndEditing={(event) => onChangeText(event.nativeEvent.text)}
        placeholder={placeholder}
        placeholderTextColor={theme.textSecondary}
        keyboardType={numeric ? 'decimal-pad' : 'default'}
        autoCorrect={false}
        accessibilityLabel={label}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: Spacing.one },
  input: { padding: Spacing.three, borderRadius: Spacing.three, fontSize: 16 },
});
