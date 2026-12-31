import { router, useLocalSearchParams } from 'expo-router';
import { StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { SheetHeader } from '@/components/sheet-header';
import { ThemedView } from '@/components/themed-view';
import { ExerciseDetailsView } from '@/components/workout/exercise-details';

/** One exercise: what it works, what it needs, and how to do it. */
export default function ExerciseScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.container}>
        <SheetHeader onClose={() => router.back()} />
        <ExerciseDetailsView id={id} />
      </SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({ container: { flex: 1 } });
