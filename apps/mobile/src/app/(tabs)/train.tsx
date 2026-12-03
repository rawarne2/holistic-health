import { router } from 'expo-router';
import { StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/button';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { WorkoutBar } from '@/components/workout/workout-bar';
import { Spacing } from '@/constants/theme';
import { useWorkout } from '@/ctx/workout';

// A stand-in until the Train tab gets This week and Recent workouts.
export default function TrainScreen() {
  const { workout, dispatch } = useWorkout();
  const running = workout.mode === 'live' && workout.startedAt !== null;

  function open() {
    if (!running) dispatch({ type: 'start', now: new Date().toISOString() });
    router.push('/workout');
  }

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.content}>
        <ThemedText type="subtitle">Train</ThemedText>
        <Button label={running ? 'Resume workout' : 'Start workout'} onPress={open} />
      </SafeAreaView>
      <WorkoutBar />
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { flex: 1, padding: Spacing.four, gap: Spacing.three },
});
