import { muscleLabel, type Exercise } from '@hh/shared';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { searchExercises } from '@/lib/exercises';
import { useDebounced } from '@/lib/use-debounced';

const MIN_QUERY_LENGTH = 2;

/** The library stores exercise names in lower case ("crunch floor"); show them with a capital first letter. */
export const displayName = (name: string) => name.charAt(0).toUpperCase() + name.slice(1);

type OptionProps = { exercise: Exercise; disabled: boolean; onPress: () => void };

/** One exercise to pick: its name, equipment, and main muscle. */
export function ExerciseOption({ exercise, disabled, onPress }: OptionProps) {
  const detail = [exercise.equipment, exercise.main_muscle ? muscleLabel(exercise.main_muscle) : null].filter(Boolean).join(' · ');
  return (
    <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress} style={disabled ? styles.disabled : null}>
      <ThemedView style={styles.option}>
        <ThemedText type="smallBold">{displayName(exercise.name)}</ThemedText>
        {detail ? (
          <ThemedText type="small" themeColor="textSecondary">
            {detail}
          </ThemedText>
        ) : null}
      </ThemedView>
    </Pressable>
  );
}

type SearchProps = {
  busy: boolean;
  onPick: (exercise: Exercise) => void;
  /** An exercise not to offer, such as the one being changed. */
  excludeId?: string;
};

/** A search of the exercise library, for adding or picking an exercise. */
export function ExerciseSearch({ busy, onPick, excludeId }: SearchProps) {
  const theme = useTheme();
  const [text, setText] = useState('');
  const query = useDebounced(text.trim(), 250);
  const searching = query.length >= MIN_QUERY_LENGTH;
  const results = useQuery({
    queryKey: ['exercises', 'search', query],
    queryFn: () => searchExercises(query),
    enabled: searching,
    placeholderData: keepPreviousData,
  });
  const found = searching ? (results.data ?? []).filter((exercise) => exercise.id !== excludeId) : [];

  return (
    <View style={styles.list}>
      <TextInput
        style={[styles.input, { color: theme.text, backgroundColor: theme.backgroundElement }]}
        value={text}
        onChangeText={setText}
        placeholder="Search exercises"
        placeholderTextColor={theme.textSecondary}
        accessibilityLabel="Search exercises"
        autoCapitalize="none"
        autoCorrect={false}
        autoFocus
      />
      {results.isError ? <ThemedText themeColor="danger">{results.error.message}</ThemedText> : null}
      {found.map((exercise) => (
        <ExerciseOption key={exercise.id} exercise={exercise} disabled={busy} onPress={() => onPick(exercise)} />
      ))}
      {searching && results.isSuccess && !results.isPlaceholderData && found.length === 0 ? (
        <ThemedText themeColor="textSecondary">No exercises match “{query}”.</ThemedText>
      ) : null}
    </View>
  );
}

type Props = {
  /** The exercise as the AI heard it. */
  name: string;
  candidates: Exercise[];
  /** How many sets are held until an exercise is picked. */
  waiting: number;
  busy: boolean;
  onChoose: (exercise: Exercise) => void;
  onNotInLibrary: () => void;
  /** Search, recents, or create, for an exercise that is still being chosen. */
  onSearch: () => void;
};

/** An AI exercise with no clear match: its best candidates, a search, or keep it as a new exercise. */
export function ExerciseChoices({ name, candidates, waiting, busy, onChoose, onNotInLibrary, onSearch }: Props) {
  return (
    <View style={styles.list}>
      <ThemedText type="small" themeColor="textSecondary">
        Which exercise is “{name}”?{waiting > 0 ? ` ${waiting} set${waiting === 1 ? '' : 's'} waiting.` : ''}
      </ThemedText>
      {candidates.map((exercise) => (
        <ExerciseOption key={exercise.id} exercise={exercise} disabled={busy} onPress={() => onChoose(exercise)} />
      ))}
      <TextLink label="Search for another" disabled={busy} onPress={onSearch} />
      <TextLink label="Not in library" disabled={busy} onPress={onNotInLibrary} />
    </View>
  );
}

/** A quiet action inside a card, like Change match on a tray item. */
export function TextLink({
  label,
  disabled = false,
  onPress,
  destructive = false,
}: {
  label: string;
  disabled?: boolean;
  onPress: () => void;
  /** Red, for an action that removes something. */
  destructive?: boolean;
}) {
  return (
    <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress} hitSlop={Spacing.two} style={disabled ? styles.disabled : null}>
      <ThemedText type="linkPrimary" themeColor={destructive ? 'danger' : undefined}>
        {label}
      </ThemedText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  list: { gap: Spacing.two },
  option: { padding: Spacing.three, borderRadius: Spacing.three, gap: Spacing.half },
  input: { padding: Spacing.three, borderRadius: Spacing.three, fontSize: 16 },
  disabled: { opacity: 0.5 },
});
