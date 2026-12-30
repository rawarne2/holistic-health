import { newestWeek } from '@hh/shared';
import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { Pressable, StyleSheet } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Radius, Spacing } from '@/constants/theme';
import { useNow } from '@/hooks/use-now';
import { reviewSeenQuery } from '@/lib/review';
import { isReviewNew } from '@/lib/review-text';

/** One line on Today from Sunday evening to Tuesday, until the review is opened. `today` is "YYYY-MM-DD". */
export function ReviewReady({ today }: { today: string }) {
  const now = useNow();
  const seen = useQuery(reviewSeenQuery);
  if (seen.data === undefined || !isReviewNew(today, newestWeek(today, now.getHours()), seen.data)) return null;
  return (
    <Pressable accessibilityRole="button" onPress={() => router.navigate('/progress')}>
      <ThemedView type="backgroundElement" style={styles.card}>
        <ThemedText>Your week is ready to look back on</ThemedText>
        <ThemedText type="linkPrimary">See it</ThemedText>
      </ThemedView>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.one,
    padding: Spacing.three,
    borderRadius: Radius.card,
  },
});
