import { StyleSheet, View } from 'react-native';

import { PlaceholderScreen } from '@/components/placeholder-screen';
import { WorkoutBar } from '@/components/workout/workout-bar';

export default function CoachScreen() {
  return (
    <View style={styles.container}>
      <PlaceholderScreen title="Coach" comingIn="Chat and check-ins arrive in Milestone 2." />
      <WorkoutBar />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
});
