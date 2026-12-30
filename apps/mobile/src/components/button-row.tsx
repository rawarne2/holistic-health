import { Children, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { Spacing } from '@/constants/theme';
import { useLargeText } from '@/hooks/use-large-text';

/** Buttons side by side in equal shares. At large text a share would break words, so they go under each other. */
export function ButtonRow({ children }: { children: ReactNode }) {
  const largeText = useLargeText();
  return (
    <View style={largeText ? styles.stacked : styles.row}>
      {Children.map(children, (button) => (button ? <View style={largeText ? null : styles.share}>{button}</View> : null))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: Spacing.two },
  stacked: { gap: Spacing.two },
  share: { flex: 1 },
});
