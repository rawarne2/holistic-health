import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { TextLink } from '@/components/workout/exercise-choices';
import { Spacing } from '@/constants/theme';

type Props = {
  /** "Close", or another word when leaving does more, such as "Cancel" when it drops what you typed. */
  label?: string;
  onClose: () => void;
  /** Shown at the right end, such as Clear. */
  children?: ReactNode;
};

/** The top row of a sheet. It sits above the scrolling content, so Close is always in reach. */
export function SheetHeader({ label = 'Close', onClose, children }: Props) {
  return (
    <View style={styles.row}>
      <TextLink label={label} onPress={onClose} />
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'center',
    columnGap: Spacing.three,
    paddingHorizontal: Spacing.four,
    paddingTop: Spacing.three,
    paddingBottom: Spacing.two,
  },
});
