import { router } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useEffect, useRef, useState } from 'react';
import { AppState, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { DayHeader } from '@/components/day/day-header';
import { DayView } from '@/components/day/day-view';
import { EarlierCard } from '@/components/earlier-card';
import { ThemedView } from '@/components/themed-view';
import { WorkoutBar } from '@/components/workout/workout-bar';
import { Spacing } from '@/constants/theme';
import { useWorkoutBarSpace } from '@/hooks/use-bar-space';
import { useTheme } from '@/hooks/use-theme';
import { dayKey } from '@/lib/day';

/** Today, or any earlier day: arrows, a swipe or the calendar move between days. */
export default function TodayScreen() {
  const theme = useTheme();
  const workoutBarSpace = useWorkoutBarSpace();
  const [date, setDate] = useState(() => new Date());

  // Coming back to the app on a new calendar day moves "Today" on to it; another day on screen stays put.
  const lastToday = useRef(dayKey(new Date()));
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return;
      const now = new Date();
      const before = lastToday.current;
      lastToday.current = dayKey(now);
      if (lastToday.current !== before) setDate((shown) => (dayKey(shown) === before ? now : shown));
    });
    return () => subscription.remove();
  }, []);

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
        <View style={styles.header}>
          <DayHeader
            date={date}
            onChangeDate={setDate}
            trailing={
              <Pressable accessibilityRole="button" accessibilityLabel="Profile" onPress={() => router.push('/profile')}>
                <ThemedView type="backgroundElement" style={styles.avatar}>
                  <SymbolView
                    name={{ ios: 'person.fill', android: 'account_circle', web: 'account_circle' }}
                    tintColor={theme.accent}
                    size={20}
                  />
                </ThemedView>
              </Pressable>
            }
          />
        </View>
        <DayView date={date} onChangeDate={setDate} showTodayExtras />
      </SafeAreaView>
      <EarlierCard lift={workoutBarSpace} />
      <WorkoutBar />
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  safeArea: { flex: 1 },
  header: { paddingHorizontal: Spacing.four, paddingTop: Spacing.four },
  avatar: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
});
