import { canLogSet, kindOf, type ExerciseKind, type LoggedSet, type SessionExercise, type SetValues } from '@hh/shared';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Button } from '@/components/button';
import { ThemedText } from '@/components/themed-text';
import { TextLink } from '@/components/workout/exercise-choices';
import { draftFromValues, SetFields, valuesFromDraft, type SetDraft } from '@/components/workout/next-set-row';
import { Spacing } from '@/constants/theme';

const weightText = (set: SetValues) => `${set.weight}${set.weight_unit === 'kg' ? ' kg' : ''}`;

const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

/** A set in a few characters: "135×10", "W 95×10", "+25×8", "12 reps", "45 s", "20:00 · 2 mi". Pounds are not written out. */
export function setLabel(set: SetValues, kind: ExerciseKind): string {
  let text: string;
  switch (kind) {
    case 'weight_reps':
      text = set.weight !== null ? `${weightText(set)}×${set.reps ?? 0}` : `${set.reps ?? 0} reps`;
      break;
    case 'bodyweight':
      text = set.weight ? `+${weightText(set)}×${set.reps ?? 0}` : `${set.reps ?? 0} reps`;
      break;
    case 'hold':
      text = `${set.seconds ?? 0} s`;
      break;
    case 'cardio':
      text = [clock(set.seconds ?? 0), set.distance ? `${set.distance} ${set.distance_unit}` : null].filter(Boolean).join(' · ');
      break;
  }
  return set.is_warmup ? `W ${text}` : text;
}

type Props = {
  exercise: SessionExercise;
  set: LoggedSet;
  index: number;
  /** The workout is being saved: the set can't be changed. */
  disabled: boolean;
  onSave: (values: SetValues) => void;
  onRemove: () => void;
};

/** A logged set. Tap it to change its numbers in place; an edit is kept only when it is a complete set. */
export function SetRow({ exercise, set, index, disabled, onSave, onRemove }: Props) {
  const kind = kindOf(exercise);
  const [draft, setDraft] = useState<SetDraft | null>(null);

  if (draft) {
    const values = valuesFromDraft(draft, kind);
    return (
      <View style={styles.editing}>
        <ThemedText type="small" themeColor="textSecondary">
          Set {index + 1}
        </ThemedText>
        <SetFields kind={kind} draft={draft} onChange={setDraft} disabled={disabled} />
        <Button
          label="Save set"
          disabled={disabled || !canLogSet(exercise, values)}
          onPress={() => {
            onSave(values);
            setDraft(null);
          }}
        />
        <TextLink label="Cancel" disabled={disabled} onPress={() => setDraft(null)} />
      </View>
    );
  }

  const label = setLabel(set, kind);
  return (
    <View style={styles.row}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Set ${index + 1}, ${label}. Tap to edit.`}
        disabled={disabled}
        onPress={() => setDraft(draftFromValues(set, kind))}
        style={styles.body}>
        <ThemedText type="small" themeColor="textSecondary" style={styles.number}>
          {index + 1}
        </ThemedText>
        <ThemedText>{label}</ThemedText>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Remove set ${index + 1}`}
        hitSlop={Spacing.two}
        disabled={disabled}
        onPress={onRemove}
        style={disabled ? styles.disabled : null}>
        <ThemedText type="linkPrimary" themeColor="danger">
          Remove
        </ThemedText>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  body: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  number: { minWidth: Spacing.three },
  editing: { gap: Spacing.two },
  disabled: { opacity: 0.5 },
});
