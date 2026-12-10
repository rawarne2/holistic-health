import { canLogSet, kindOf, nextSetPrefill, type ExerciseKind, type SessionExercise, type SetValues } from '@hh/shared';
import { useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';

import { Button } from '@/components/button';
import { Chip } from '@/components/chip';
import { IconButton } from '@/components/icon-button';
import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing } from '@/constants/theme';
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

const sameDraft = (a: SetDraft, b: SetDraft) =>
  a.weight === b.weight &&
  a.reps === b.reps &&
  a.seconds === b.seconds &&
  a.distance === b.distance &&
  a.weight_unit === b.weight_unit &&
  a.distance_unit === b.distance_unit &&
  a.is_warmup === b.is_warmup;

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
  disabled: boolean;
  /** The unit shown after the field; tapping it switches to the other unit. */
  unit?: { label: string; onToggle: () => void };
};

function Field({ label, value, onChangeText, whole = false, placeholder, disabled, unit }: FieldProps) {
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
          editable={!disabled}
          keyboardType={whole ? 'number-pad' : 'decimal-pad'}
          placeholder={placeholder}
          placeholderTextColor={theme.textSecondary}
          accessibilityLabel={label}
          selectTextOnFocus
        />
        {unit ? (
          <Pressable accessibilityRole="button" accessibilityLabel={`Unit: ${unit.label}. Tap to switch.`} hitSlop={Spacing.two} disabled={disabled} onPress={unit.onToggle}>
            <ThemedText type="linkPrimary">{unit.label}</ThemedText>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

type SetFieldsProps = { kind: ExerciseKind; draft: SetDraft; onChange: (draft: SetDraft) => void; disabled?: boolean };

/**
 * Only the fields the exercise's kind uses, plus the warm-up toggle. A bodyweight exercise's added weight
 * stays out of the way behind its own toggle until it is wanted (or the set already has one).
 */
export function SetFields({ kind, draft, onChange, disabled = false }: SetFieldsProps) {
  const set = (patch: Partial<SetDraft>) => {
    if (!disabled) onChange({ ...draft, ...patch });
  };
  const [addingWeight, setAddingWeight] = useState(draft.weight.trim() !== '');
  const showAddedWeight = kind === 'bodyweight' && (addingWeight || draft.weight.trim() !== '');
  const weightUnit = {
    label: draft.weight_unit,
    onToggle: () => set({ weight_unit: draft.weight_unit === 'lb' ? 'kg' : 'lb' }),
  };
  return (
    <View style={styles.setFields}>
      <View style={styles.fields}>
        {kind === 'weight_reps' ? (
          <>
            <Field disabled={disabled} label="Weight" value={draft.weight} onChangeText={(weight) => set({ weight })} unit={weightUnit} />
            <Field disabled={disabled} label="Reps" value={draft.reps} onChangeText={(reps) => set({ reps })} whole />
          </>
        ) : null}
        {kind === 'bodyweight' ? (
          <>
            <Field disabled={disabled} label="Reps" value={draft.reps} onChangeText={(reps) => set({ reps })} whole />
            {showAddedWeight ? (
              <Field
                disabled={disabled}
                label="Added weight"
                value={draft.weight}
                onChangeText={(weight) => set({ weight })}
                placeholder="0"
                unit={weightUnit}
              />
            ) : null}
          </>
        ) : null}
        {kind === 'hold' ? <Field disabled={disabled} label="Seconds" value={draft.seconds} onChangeText={(seconds) => set({ seconds })} whole /> : null}
        {kind === 'cardio' ? (
          <>
            <Field disabled={disabled} label="Minutes" value={draft.seconds} onChangeText={(seconds) => set({ seconds })} />
            <Field
              disabled={disabled}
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
      </View>
      <View style={styles.toggles}>
        <Chip label="Warm-up set" selected={draft.is_warmup} onPress={() => set({ is_warmup: !draft.is_warmup })} />
        {kind === 'bodyweight' ? (
          <Chip
            label="Added weight"
            selected={showAddedWeight}
            onPress={() => {
              if (disabled) return;
              // Turning it off drops the weight, so the set is logged as bodyweight only.
              if (showAddedWeight) set({ weight: '' });
              setAddingWeight(!showAddedWeight);
            }}
          />
        ) : null}
      </View>
    </View>
  );
}

const MAX_SETS_AT_ONCE = 10;

/** A stepper for how many sets to log: "−  3 sets  +". */
function SetCount({ count, onChange, disabled }: { count: number; onChange: (count: number) => void; disabled: boolean }) {
  return (
    <View style={styles.count}>
      <ThemedText type="small" themeColor="textSecondary" style={styles.countLabel}>
        How many sets
      </ThemedText>
      <IconButton
        icon={{ ios: 'minus.circle', android: 'remove_circle_outline', web: 'remove_circle_outline' }}
        label="One set fewer"
        color="accent"
        disabled={disabled || count <= 1}
        onPress={() => onChange(count - 1)}
      />
      <ThemedText
        type="smallBold"
        style={styles.countValue}
        accessibilityLiveRegion="polite"
        accessibilityLabel={`${count} ${count === 1 ? 'set' : 'sets'}`}>
        {count}
      </ThemedText>
      <IconButton
        icon={{ ios: 'plus.circle', android: 'add_circle_outline', web: 'add_circle_outline' }}
        label="One set more"
        color="accent"
        disabled={disabled || count >= MAX_SETS_AT_ONCE}
        onPress={() => onChange(count + 1)}
      />
    </View>
  );
}

type Props = { exercise: SessionExercise; onLog: (values: SetValues) => void; disabled: boolean };

/**
 * The next set to log, prefilled from last time or the last set logged. Give it a key that changes after each
 * logged set, so the next one starts from a fresh prefill.
 */
export function NextSetRow({ exercise, onLog, disabled }: Props) {
  const kind = kindOf(exercise);
  const prefill = draftFromValues(nextSetPrefill(exercise), kind);
  // The prefill the row last showed. When it changes (the last set was edited, or last time arrived), an
  // untouched row follows it; once the person has changed anything, their draft stays.
  const [shownPrefill, setShownPrefill] = useState(prefill);
  const [draft, setDraft] = useState(prefill);
  const [touched, setTouched] = useState(false);
  if (!sameDraft(prefill, shownPrefill)) {
    setShownPrefill(prefill);
    if (!touched) setDraft(prefill);
  }
  function change(next: SetDraft) {
    setDraft(next);
    setTouched(true);
  }
  // How many identical sets this logs at once, for "4 sets of 10" without logging each one.
  const [count, setCount] = useState(1);
  const values = valuesFromDraft(draft, kind);
  const first = exercise.sets.length + 1;
  return (
    <View style={styles.next}>
      <ThemedText type="small" themeColor="textSecondary">
        {count === 1 ? `Set ${first}` : `Sets ${first}–${first + count - 1}`}
      </ThemedText>
      <SetFields kind={kind} draft={draft} onChange={change} disabled={disabled} />
      <SetCount count={count} onChange={setCount} disabled={disabled} />
      <Button
        label={count === 1 ? 'Log set' : `Log ${count} sets`}
        disabled={disabled || !canLogSet(exercise, values)}
        onPress={() => {
          for (let i = 0; i < count; i += 1) onLog(values);
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  next: { gap: Spacing.two },
  fields: { flexDirection: 'row', alignItems: 'flex-end', gap: Spacing.two },
  field: { flex: 1, gap: Spacing.one },
  inputRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  input: { flex: 1, paddingHorizontal: Spacing.three, height: 44, borderRadius: Radius.control, fontSize: 17, fontVariant: ['tabular-nums'] },
  setFields: { gap: Spacing.two },
  toggles: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  count: { flexDirection: 'row', alignItems: 'center', gap: Spacing.one },
  countLabel: { flex: 1 },
  countValue: { fontSize: 17, minWidth: 24, textAlign: 'center', fontVariant: ['tabular-nums'] },
});
