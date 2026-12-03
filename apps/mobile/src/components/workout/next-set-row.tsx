import { canLogSet, kindOf, nextSetPrefill, type ExerciseKind, type SessionExercise, type SetValues } from '@hh/shared';
import { useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';

import { Button } from '@/components/button';
import { Chip } from '@/components/chip';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

/** A set's numbers as typed. Cardio time is typed in minutes and stored in seconds. */
export type SetDraft = {
  weight: string;
  reps: string;
  seconds: string;
  distance: string;
  weight_unit: SetValues['weight_unit'];
  distance_unit: SetValues['distance_unit'];
  is_warmup: boolean;
};

const shown = (n: number | null) => (n === null ? '' : String(n));

export function draftFromValues(values: SetValues, kind: ExerciseKind): SetDraft {
  const minutes = values.seconds === null ? null : Math.round((values.seconds / 60) * 100) / 100;
  return {
    weight: shown(values.weight),
    reps: shown(values.reps),
    seconds: shown(kind === 'cardio' ? minutes : values.seconds),
    distance: shown(values.distance),
    weight_unit: values.weight_unit,
    distance_unit: values.distance_unit,
    is_warmup: values.is_warmup,
  };
}

/** A typed number, or null when it is blank, negative, or not a number (or not whole, when `whole`). */
function parse(text: string, whole: boolean): number | null {
  const trimmed = text.trim().replace(',', '.');
  if (trimmed === '') return null;
  const n = Number(trimmed);
  if (!Number.isFinite(n) || n < 0 || (whole && !Number.isInteger(n))) return null;
  return n;
}

/** The set the draft describes. Fields the kind doesn't use are left empty. */
export function valuesFromDraft(draft: SetDraft, kind: ExerciseKind): SetValues {
  const lifts = kind === 'weight_reps' || kind === 'bodyweight';
  const minutes = parse(draft.seconds, false);
  return {
    reps: lifts ? parse(draft.reps, true) : null,
    weight: lifts ? parse(draft.weight, false) : null,
    weight_unit: draft.weight_unit,
    seconds: kind === 'hold' ? parse(draft.seconds, true) : kind === 'cardio' && minutes !== null ? Math.round(minutes * 60) : null,
    distance: kind === 'cardio' ? parse(draft.distance, false) : null,
    distance_unit: draft.distance_unit,
    is_warmup: draft.is_warmup,
  };
}

type FieldProps = {
  label: string;
  value: string;
  onChangeText: (text: string) => void;
  whole?: boolean;
  placeholder?: string;
  /** The unit shown after the field; tapping it switches to the other unit. */
  unit?: { label: string; onToggle: () => void };
};

function Field({ label, value, onChangeText, whole = false, placeholder, unit }: FieldProps) {
  const theme = useTheme();
  return (
    <View style={styles.field}>
      <ThemedText type="small" themeColor="textSecondary">
        {label}
      </ThemedText>
      <View style={styles.inputRow}>
        <TextInput
          style={[styles.input, { color: theme.text, backgroundColor: theme.background }]}
          value={value}
          onChangeText={onChangeText}
          keyboardType={whole ? 'number-pad' : 'decimal-pad'}
          placeholder={placeholder}
          placeholderTextColor={theme.textSecondary}
          accessibilityLabel={label}
          selectTextOnFocus
        />
        {unit ? (
          <Pressable accessibilityRole="button" accessibilityLabel={`Unit: ${unit.label}. Tap to switch.`} hitSlop={Spacing.two} onPress={unit.onToggle}>
            <ThemedText type="linkPrimary">{unit.label}</ThemedText>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

type SetFieldsProps = { kind: ExerciseKind; draft: SetDraft; onChange: (draft: SetDraft) => void };

/** Only the fields the exercise's kind uses, plus the warm-up toggle. */
export function SetFields({ kind, draft, onChange }: SetFieldsProps) {
  const set = (patch: Partial<SetDraft>) => onChange({ ...draft, ...patch });
  const weightUnit = {
    label: draft.weight_unit,
    onToggle: () => set({ weight_unit: draft.weight_unit === 'lb' ? 'kg' : 'lb' }),
  };
  return (
    <View style={styles.fields}>
      {kind === 'weight_reps' ? (
        <>
          <Field label="Weight" value={draft.weight} onChangeText={(weight) => set({ weight })} unit={weightUnit} />
          <Field label="Reps" value={draft.reps} onChangeText={(reps) => set({ reps })} whole />
        </>
      ) : null}
      {kind === 'bodyweight' ? (
        <>
          <Field label="Reps" value={draft.reps} onChangeText={(reps) => set({ reps })} whole />
          <Field
            label="Added weight"
            value={draft.weight}
            onChangeText={(weight) => set({ weight })}
            placeholder="None"
            unit={weightUnit}
          />
        </>
      ) : null}
      {kind === 'hold' ? <Field label="Seconds" value={draft.seconds} onChangeText={(seconds) => set({ seconds })} whole /> : null}
      {kind === 'cardio' ? (
        <>
          <Field label="Minutes" value={draft.seconds} onChangeText={(seconds) => set({ seconds })} />
          <Field
            label="Distance"
            value={draft.distance}
            onChangeText={(distance) => set({ distance })}
            placeholder="Optional"
            unit={{
              label: draft.distance_unit,
              onToggle: () => set({ distance_unit: draft.distance_unit === 'mi' ? 'km' : 'mi' }),
            }}
          />
        </>
      ) : null}
      <View style={styles.warmup}>
        <Chip label="W" selected={draft.is_warmup} onPress={() => set({ is_warmup: !draft.is_warmup })} />
      </View>
    </View>
  );
}

type Props = { exercise: SessionExercise; onLog: (values: SetValues) => void };

/**
 * The next set to log, prefilled from last time or the last set logged. Give it a key that changes after each
 * logged set, so the next one starts from a fresh prefill.
 */
export function NextSetRow({ exercise, onLog }: Props) {
  const kind = kindOf(exercise);
  const [draft, setDraft] = useState(() => draftFromValues(nextSetPrefill(exercise), kind));
  const values = valuesFromDraft(draft, kind);
  return (
    <View style={styles.next}>
      <ThemedText type="small" themeColor="textSecondary">
        Set {exercise.sets.length + 1}
      </ThemedText>
      <SetFields kind={kind} draft={draft} onChange={setDraft} />
      <Button label="Log set" disabled={!canLogSet(exercise, values)} onPress={() => onLog(values)} />
    </View>
  );
}

const styles = StyleSheet.create({
  next: { gap: Spacing.two },
  fields: { flexDirection: 'row', alignItems: 'flex-end', gap: Spacing.two },
  field: { flex: 1, gap: Spacing.one },
  inputRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  input: { flex: 1, padding: Spacing.two, borderRadius: Spacing.two, fontSize: 16 },
  warmup: { paddingBottom: Spacing.half },
});
