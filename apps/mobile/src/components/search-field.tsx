import { SymbolView } from 'expo-symbols';
import { StyleSheet, TextInput, type TextInputProps } from 'react-native';

import { ThemedView } from '@/components/themed-view';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

type Props = Pick<TextInputProps, 'value' | 'onChangeText'> & {
  /** What it searches, e.g. "Search foods". Also what VoiceOver says. */
  label: string;
};

/** A search box with a magnifying glass and a clear button. */
export function SearchField({ label, value, onChangeText }: Props) {
  const theme = useTheme();
  return (
    <ThemedView type="backgroundElement" style={styles.box}>
      <SymbolView name={{ ios: 'magnifyingglass', android: 'search', web: 'search' }} size={18} tintColor={theme.textSecondary} />
      <TextInput
        style={[styles.input, { color: theme.text }]}
        value={value}
        onChangeText={onChangeText}
        placeholder={label}
        placeholderTextColor={theme.textSecondary}
        autoCapitalize="none"
        autoCorrect={false}
        clearButtonMode="while-editing"
        returnKeyType="search"
        accessibilityLabel={label}
      />
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  box: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, paddingHorizontal: Spacing.three, borderRadius: Radius.control },
  input: { flex: 1, minHeight: 48, fontSize: 17 },
});
