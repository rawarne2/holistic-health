import { countMuscles, muscleLabel, topGroups, workoutDisplayName, type CountedSet } from '@hh/shared';
import { Alert, Pressable, StyleSheet, View } from 'react-native';

import { IconButton } from '@/components/icon-button';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { TextLink } from '@/components/workout/exercise-choices';
import { Radius, Spacing } from '@/constants/theme';
import type { LoggedWorkout } from '@/lib/workouts';

function whenLabel(iso: string): string {
  const date = new Date(iso);
  const time = date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  const today = new Date();
  const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
  if (date.toDateString() === today.toDateString()) return `Today ${time}`;
  if (date.toDateString() === yesterday.toDateString()) return `Yesterday ${time}`;
  return `${date.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' })} ${time}`;
}

function durationText(startedAt: string, endedAt: string): string {
  const minutes = Math.max(0, Math.floor((new Date(endedAt).getTime() - new Date(startedAt).getTime()) / 60_000));
  return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
}

type Props = {
  workout: LoggedWorkout;
  onPress: () => void;
  /**
   * Sets up a workout prefilled from this one. Disabled while a workout is already running or ready.
   * Left out on a past day, which hides the link.
   */
  onSameAsLastTime?: () => void;
  sameDisabled?: boolean;
  /** When given, a menu (the ellipsis) offers Delete. Today uses it; the Train list does not. */
  onDelete?: () => void;
};

/** One past workout: its name, when, how long, how many sets, and its top muscle groups. */
export function WorkoutRow({ workout, onPress, onSameAsLastTime, sameDisabled = false, onDelete }: Props) {
  const counted: CountedSet[] = workout.exercises.flatMap(({ exercise, sets }) =>
    sets.map((set) => ({
      is_warmup: set.is_warmup,
      main_muscle: exercise.main_muscle,
      secondary_muscles: exercise.secondary_muscles,
    })),
  );
  const counts = countMuscles(counted);
  const name = workoutDisplayName(workout.name, counts);
  const groups = topGroups(counts, 3).map((group) => muscleLabel(group));
  const meta = `${whenLabel(workout.started_at)} · ${durationText(workout.started_at, workout.ended_at)} · ${counted.length} set${counted.length === 1 ? '' : 's'}`;

  return (
    <ThemedView type="backgroundElement" style={styles.card}>
      <Pressable accessibilityRole="button" accessibilityLabel={`${name}, ${meta}`} accessibilityHint="Opens this workout" onPress={onPress}>
        <View style={styles.body}>
          <ThemedText type="heading">{name}</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            {meta}
          </ThemedText>
          {groups.length > 0 ? (
            <ThemedText type="small" themeColor="textSecondary">
              {groups.join(' · ')}
            </ThemedText>
          ) : null}
        </View>
      </Pressable>
      {onSameAsLastTime ? (
        <View style={styles.action}>
          <TextLink label="Same as last time" disabled={sameDisabled} onPress={onSameAsLastTime} />
        </View>
      ) : null}
      {onDelete ? (
        // Like a meal card: deleting sits behind a menu so the card stays quiet.
        <View style={styles.more}>
          <IconButton
            icon={{ ios: 'ellipsis', android: 'more_horiz', web: 'more_horiz' }}
            label={`More for ${name}`}
            onPress={() =>
              Alert.alert(name, undefined, [
                { text: 'Edit', onPress },
                { text: 'Delete', style: 'destructive', onPress: onDelete },
                { text: 'Cancel', style: 'cancel' },
              ])
            }
          />
        </View>
      ) : null}
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: Radius.card },
  body: { padding: Spacing.three, paddingRight: Spacing.six, gap: Spacing.one },
  more: { position: 'absolute', top: Spacing.two, right: Spacing.two },
  action: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: Spacing.three, paddingBottom: Spacing.three },
});
