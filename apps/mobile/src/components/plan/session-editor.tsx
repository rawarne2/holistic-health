import { countMuscles, PLAN_LIMITS, workoutDisplayName, type DistanceUnit, type SessionKind } from '@hh/shared';
import { useQuery } from '@tanstack/react-query';
import { StyleSheet, TextInput, View } from 'react-native';

import { Button } from '@/components/button';
import { Chip } from '@/components/chip';
import { IconButton } from '@/components/icon-button';
import { ExtrasEditor } from '@/components/plan/extras-editor';
import { PlanExerciseRow } from '@/components/plan/plan-exercise-row';
import { NumberField } from '@/components/targets/number-field';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { TextLink } from '@/components/workout/exercise-choices';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { DEFAULT_NAMES, fillFromWorkout, type SessionForm } from '@/lib/plan-form';
import { recentWorkouts, type LoggedWorkout } from '@/lib/workouts';

export const KIND_LABELS: Record<SessionKind, string> = {
  workout: 'Workout',
  run: 'Run',
  activity: 'Other activity',
  rest: 'Rest day',
};

const NAME_FIELDS: Record<Exclude<SessionKind, 'rest'>, { label: string; placeholder: string }> = {
  // A blank workout or run is saved under its placeholder.
  workout: { label: 'Workout name', placeholder: DEFAULT_NAMES.workout },
  run: { label: 'Run name', placeholder: DEFAULT_NAMES.run },
  activity: { label: 'Activity name', placeholder: 'e.g. Yoga' },
};

const DISTANCE_UNITS: DistanceUnit[] = ['mi', 'km'];

type Props = {
  session: SessionForm;
  /** Takes a function, so a change made from the exercise picker or in quick succession never works on an old form. */
  onChange: (update: (session: SessionForm) => SessionForm) => void;
  onRemove: () => void;
  /** Opens the exercise picker for this session. */
  onAddExercise: () => void;
};

/** One session of a planned day, as a card: its kind, its name, and its distance or exercises. */
export function SessionEditor({ session, onChange, onRemove, onAddExercise }: Props) {
  const theme = useTheme();
  const { kind, name, distance, distanceUnit } = session;
  const set = (change: Partial<SessionForm>) => onChange((current) => ({ ...current, ...change }));
  const nameField = kind === 'rest' ? null : NAME_FIELDS[kind];

  return (
    <ThemedView type="backgroundElement" style={styles.card}>
      <View style={styles.header}>
        <ThemedText type="heading" style={styles.grow}>
          {KIND_LABELS[kind]}
        </ThemedText>
        <IconButton
          icon={{ ios: 'trash', android: 'delete', web: 'delete' }}
          label={`Remove ${name.trim() || KIND_LABELS[kind]}`}
          onPress={onRemove}
        />
      </View>
      {nameField ? (
        <TextInput
          style={[styles.input, { color: theme.text, backgroundColor: theme.backgroundSelected }]}
          value={name}
          onChangeText={(text) => set({ name: text })}
          placeholder={nameField.placeholder}
          placeholderTextColor={theme.textSecondary}
          accessibilityLabel={nameField.label}
          maxLength={PLAN_LIMITS.name}
          returnKeyType="done"
        />
      ) : null}
      {kind === 'run' ? (
        <View style={styles.distance}>
          <NumberField
            label="Distance (optional)"
            spokenLabel="Distance, optional"
            value={distance}
            onChangeText={(text) => set({ distance: text })}
            decimal
            fill="backgroundSelected"
            selectTextOnFocus
          />
          <View style={styles.units}>
            {DISTANCE_UNITS.map((unit) => (
              <Chip key={unit} label={unit} selected={distanceUnit === unit} onPress={() => set({ distanceUnit: unit })} />
            ))}
          </View>
        </View>
      ) : null}
      {session.extras && kind !== 'rest' ? (
        <ExtrasEditor
          kind={kind}
          extras={session.extras}
          onChange={(change) => onChange((current) => (current.extras ? { ...current, extras: { ...current.extras, ...change } } : current))}
        />
      ) : null}
      {kind === 'workout' ? <Exercises session={session} onChange={onChange} onAddExercise={onAddExercise} /> : null}
    </ThemedView>
  );
}

function Exercises({ session, onChange, onAddExercise }: Omit<Props, 'onRemove'>) {
  const { exercises } = session;
  const full = exercises.length >= PLAN_LIMITS.exercises;
  return (
    <>
      {exercises.map((planned) => (
        <PlanExerciseRow
          key={planned.id}
          planned={planned}
          onChange={(change) =>
            onChange((current) => ({
              ...current,
              exercises: current.exercises.map((e) => (e.id === planned.id ? { ...e, ...change } : e)),
            }))
          }
          onRemove={() =>
            onChange((current) => ({ ...current, exercises: current.exercises.filter((e) => e.id !== planned.id) }))
          }
        />
      ))}
      <Button label="Add exercise" icon="plus" kind="secondary" disabled={full} onPress={onAddExercise} />
      {full ? (
        <ThemedText type="small" themeColor="textSecondary">
          A workout takes up to {PLAN_LIMITS.exercises} exercises.
        </ThemedText>
      ) : null}
      {exercises.length === 0 ? (
        <RecentWorkouts
          onUse={(name, logged) => onChange((current) => fillFromWorkout(current, name, logged.exercises))}
        />
      ) : null}
    </>
  );
}

const MOST_RECENT = 5;

/** "Use Morning workout, Dec 9": recent workouts to copy the exercises from. */
function RecentWorkouts({ onUse }: { onUse: (name: string, workout: LoggedWorkout) => void }) {
  // The same query as Train's list, so it is usually there already.
  const recent = useQuery({ queryKey: ['workouts', 'recent'], queryFn: () => recentWorkouts(10) });
  const usable = (recent.data ?? []).filter((workout) => workout.exercises.length > 0).slice(0, MOST_RECENT);
  if (!recent.data && recent.isError) return <ThemedText themeColor="danger">{recent.error.message}</ThemedText>;
  return usable.map((workout) => {
    const name = nameOf(workout);
    return <TextLink key={workout.id} label={`Use ${name}, ${dateOf(workout)}`} onPress={() => onUse(name, workout)} />;
  });
}

const nameOf = ({ name, exercises }: LoggedWorkout): string =>
  workoutDisplayName(
    name,
    countMuscles(exercises.flatMap(({ exercise, sets }) => sets.map(({ is_warmup }) => ({ ...exercise, is_warmup })))),
  );

/** "Dec 9", with the year when it is not this one. */
function dateOf({ started_at }: LoggedWorkout): string {
  const date = new Date(started_at);
  const year = date.getFullYear() === new Date().getFullYear() ? undefined : 'numeric';
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year });
}

const styles = StyleSheet.create({
  card: { padding: Spacing.three, borderRadius: Radius.card, gap: Spacing.three },
  header: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  grow: { flex: 1 },
  input: { padding: Spacing.three, borderRadius: Radius.control, fontSize: 17 },
  distance: { flexDirection: 'row', alignItems: 'flex-end', gap: Spacing.three },
  units: { flexDirection: 'row', gap: Spacing.two, paddingBottom: Spacing.two },
});
