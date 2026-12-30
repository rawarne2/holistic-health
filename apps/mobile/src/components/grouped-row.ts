import { StyleSheet, type ViewStyle } from 'react-native';

import { Radius } from '@/constants/theme';

/** Rounds only the ends of a list, so its rows read as one card. */
export function groupedRow(index: number, count: number): ViewStyle {
  return {
    ...styles.middle,
    ...(index === 0 ? styles.first : null),
    ...(index === count - 1 ? styles.last : null),
  };
}

const styles = StyleSheet.create({
  middle: { borderRadius: 0 },
  first: { borderTopLeftRadius: Radius.card, borderTopRightRadius: Radius.card },
  last: { borderBottomLeftRadius: Radius.card, borderBottomRightRadius: Radius.card },
});
