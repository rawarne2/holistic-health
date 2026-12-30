import { calculateTargets } from '@hh/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { Alert, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/button';
import { AnswersForm } from '@/components/targets/answers-form';
import { ResultCard } from '@/components/targets/result-card';
import { SheetHeader } from '@/components/sheet-header';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { dayKey } from '@/lib/day';
import { removeTargets, saveTargets, saveUnits, targetsQuery, unitsQuery, type DailyTargets, type Units } from '@/lib/targets';
import {
  answersFrom,
  emptyForm,
  formFromTargets,
  numbersText,
  problemText,
  readNumbers,
  rowsAfterSave,
  switchUnits,
  targetsRow,
  typeNumber,
  type MeasureField,
} from '@/lib/targets-form';

/** Set, change or remove your daily calorie and macro targets. */
export default function TargetsScreen() {
  const targets = useQuery(targetsQuery);
  const units = useQuery(unitsQuery);
  const error = targets.error ?? units.error;

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.container} edges={['left', 'right']}>
        <SheetHeader onClose={() => router.back()} />
        {/* Data first: once loaded, a refresh that fails must not replace a form being filled in. */}
        {targets.data && units.data ? (
          <TargetsEditor saved={targets.data} savedUnits={units.data} />
        ) : error ? (
          <View style={styles.content}>
            <ThemedText themeColor="danger">{error.message}</ThemedText>
            <Button
              label="Try again"
              kind="secondary"
              onPress={() => {
                if (targets.isError) void targets.refetch();
                if (units.isError) void units.refetch();
              }}
            />
          </View>
        ) : (
          <ThemedText style={styles.content}>Loading…</ThemedText>
        )}
      </SafeAreaView>
    </ThemedView>
  );
}

type EditorProps = {
  /** Every saved set of targets, newest first. The newest fills in the form when it opens. */
  saved: DailyTargets[];
  savedUnits: Units;
};

function TargetsEditor({ saved, savedUnits }: EditorProps) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState(() => (saved[0] ? formFromTargets(saved[0], savedUnits) : emptyForm(savedUnits)));

  const today = dayKey(new Date());
  const [focusedMeasure, setFocusedMeasure] = useState<MeasureField | null>(null);
  const problem = problemText(form, today, focusedMeasure !== null);
  const complete = answersFrom(form);
  // A problem stops the targets even while it is not shown yet.
  const answers = problemText(form, today) ? null : complete;
  const calculated = answers && calculateTargets(answers, today);
  const text = calculated && (form.edited ?? numbersText(calculated));
  const read = answers && text && readNumbers(text, answers.sex);
  const numbers = read?.numbers ?? null;

  /** Puts the change in the cache at once, so reopening this screen never shows the old answers, then refreshes it. */
  function updateSaved(rows: DailyTargets[]) {
    queryClient.setQueryData(targetsQuery.queryKey, rows);
    void queryClient.invalidateQueries({ queryKey: targetsQuery.queryKey });
  }

  // Set synchronously on tap, so a quick double tap saves once.
  const saving = useRef(false);
  const save = useMutation({
    mutationFn: saveTargets,
    onSuccess: (_, row) => updateSaved(rowsAfterSave(saved, row)),
    onError: () => {
      saving.current = false;
    },
  });
  const remove = useMutation({ mutationFn: removeTargets, onSuccess: () => updateSaved([]) });
  const busy = save.isPending || remove.isPending;

  function saveNow() {
    if (saving.current || !answers || !calculated || !numbers) return;
    saving.current = true;
    remove.reset();
    // The day is read now, not when the screen last drew, which may have been before midnight.
    save.mutate(targetsRow(answers, numbers, calculated, dayKey(new Date())), { onSuccess: () => router.back() });
  }

  function confirmRemove() {
    Alert.alert('Remove your targets?', 'Every day goes back to plain totals. Your meals and workouts stay.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: () => {
          save.reset();
          remove.mutate(undefined, { onSuccess: () => router.back() });
        },
      },
    ]);
  }

  // The form switches whether or not this save works. One at a time, so the last units tapped are the ones kept.
  const unitsOnServer = useRef(savedUnits);
  const rememberUnits = useMutation({
    mutationFn: saveUnits,
    scope: { id: 'units' },
    // In the cache at once, so closing right away and reopening keeps them.
    onMutate: async (units) => {
      await queryClient.cancelQueries({ queryKey: unitsQuery.queryKey });
      queryClient.setQueryData(unitsQuery.queryKey, units);
    },
    onSuccess: (_, units) => {
      unitsOnServer.current = units;
      queryClient.setQueryData(unitsQuery.queryKey, units);
    },
    onError: () => {
      queryClient.setQueryData(unitsQuery.queryKey, unitsOnServer.current);
    },
  });

  function changeUnits(units: Units) {
    if (units === form.units) return;
    setForm((current) => switchUnits(current, units));
    setFocusedMeasure(null); // the focused field may be gone, without a blur
    rememberUnits.mutate(units);
  }

  const failure = save.error ?? remove.error;

  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      // The number pads have no Done key, so a drag closes them.
      keyboardDismissMode="on-drag"
      automaticallyAdjustKeyboardInsets>
      <View style={styles.title}>
        <ThemedText type="subtitle">Daily targets</ThemedText>
        {saved.length === 0 ? (
          <ThemedText themeColor="textSecondary">
            A few questions give you an estimate of calories, protein, carbs and fat for a day. You can change any number.
          </ThemedText>
        ) : null}
      </View>
      <AnswersForm
        form={form}
        onChange={setForm}
        onChangeUnits={changeUnits}
        unitsNotSaved={rememberUnits.isError}
        onFocusMeasure={setFocusedMeasure}
        // Moving to the next field may focus it before this one blurs.
        onBlurMeasure={(field) => setFocusedMeasure((current) => (current === field ? null : current))}
      />

      {problem ? <ThemedText>{problem}</ThemedText> : null}
      {answers && calculated && text && read ? (
        <ResultCard
          answers={answers}
          calculated={calculated}
          text={text}
          numbers={numbers}
          error={read.error}
          onChangeNumber={(field, value) => setForm((current) => typeNumber(current, calculated, field, value))}
          onUseCalculated={() => setForm((current) => ({ ...current, edited: null }))}
        />
      ) : null}
      {!problem && !complete ? (
        <ThemedText themeColor="textSecondary">Answer every question to see your targets.</ThemedText>
      ) : null}

      {failure ? <ThemedText themeColor="danger">{failure.message}</ThemedText> : null}
      <Button label={save.isPending ? 'Saving…' : 'Save'} disabled={!numbers || busy} onPress={saveNow} />
      {saved.length > 0 ? (
        <Button
          label={remove.isPending ? 'Removing…' : 'Remove targets'}
          kind="destructive"
          disabled={busy}
          onPress={confirmRemove}
        />
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: Spacing.four, paddingTop: Spacing.two, gap: Spacing.four },
  title: { gap: Spacing.two },
});
