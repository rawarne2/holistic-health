import { Children, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { Spacing } from '@/constants/theme';
import { useLargeText } from '@/hooks/use-large-text';

/** Fields side by side. At large text their names would break inside a word, so they go under each other. */
export function Fields({ children }: { children: ReactNode }) {
  const largeText = useLargeText();
  if (!largeText) return <View style={styles.row}>{children}</View>;
  return Children.map(children, (field) => <View style={styles.row}>{field}</View>);
}

const styles = StyleSheet.create({ row: { flexDirection: 'row', alignItems: 'flex-end', gap: Spacing.two } });
