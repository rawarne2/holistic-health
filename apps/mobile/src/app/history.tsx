import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { DayHeader } from '@/components/day/day-header';
import { DayView } from '@/components/day/day-view';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { addDays, clampToToday, dayFromKey } from '@/lib/day';

/** The day the screen opens on: the one in `date` (never past today), or yesterday when it is missing or not a day. */
function startDay(date: string | string[] | undefined): Date {
  if (typeof date === 'string') {
    try {
      return clampToToday(dayFromKey(date));
    } catch {
      // not a day key: fall through to yesterday
    }
  }
  return addDays(new Date(), -1);
}

/** Any past day, opened from the calendar button on Food and Train. Edits and deletes here refresh Today through the shared query keys. */
export default function HistoryScreen() {
  const { date: dateParam } = useLocalSearchParams<{ date?: string }>();
  const [date, setDate] = useState(() => startDay(dateParam));

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
        <View style={styles.header}>
          <Pressable accessibilityRole="button" onPress={() => router.back()}>
            <ThemedText type="linkPrimary">Close</ThemedText>
          </Pressable>
          <DayHeader date={date} onChangeDate={setDate} />
        </View>
        {/* No Today extras here, even when swiped to today: those belong to the Today tab. */}
        {/* Adding food goes to the Food tab, under this screen: close it first (router actions run in order). */}
        <DayView date={date} onChangeDate={setDate} showTodayExtras={false} beforeOpenFood={() => router.back()} inModal />
      </SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  safeArea: { flex: 1 },
  header: { paddingHorizontal: Spacing.four, paddingTop: Spacing.four, gap: Spacing.three },
});
