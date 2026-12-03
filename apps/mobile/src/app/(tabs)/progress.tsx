import { StyleSheet, View } from 'react-native';

import { PlaceholderScreen } from '@/components/placeholder-screen';
import { WorkoutBar } from '@/components/workout/workout-bar';

export default function ProgressScreen() {
  return (
    <View style={styles.container}>
      <PlaceholderScreen title="Progress" comingIn="PRs and trends arrive in Milestone 4." />
      <WorkoutBar />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
});
