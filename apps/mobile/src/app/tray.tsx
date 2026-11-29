import {
  answerQuestion,
  NOT_SURE,
  resolvedEatenAt,
  resolvedMealType,
  trayTotals,
  type MealType,
  type TrayItem,
  withMatch,
} from '@hh/shared';
import DateTimePicker from '@react-native-community/datetimepicker';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/button';
import { Chip } from '@/components/chip';
import { MatchSheet } from '@/components/match-sheet';
import { keepOrigin, PortionSheet, trayItemAsFood } from '@/components/portion-sheet';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { TrayItemRow } from '@/components/tray-item-row';
import { Spacing } from '@/constants/theme';
import { useTray } from '@/ctx/tray';
import { recordCaptureSaved } from '@/lib/captures';
import { rematch } from '@/lib/match';
import { deleteMeal, isMealNotFound, saveMeal } from '@/lib/meals';

const MEAL_TYPES: MealType[] = ['breakfast', 'lunch', 'dinner', 'snack'];
const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** Whether a tray item has a database food whose named portions can be fetched. */
function hasFood(item: TrayItem | null): boolean {
  return item === null || item.foodId !== null;
}

export default function TrayScreen() {
  const queryClient = useQueryClient();
  const { tray, dispatch } = useTray();
  const [editing, setEditing] = useState<TrayItem | null>(null);
  const [matching, setMatching] = useState<TrayItem | null>(null);
  // The keys of the items whose answers are being re-matched, and why the last re-match failed.
  const [answering, setAnswering] = useState<ReadonlySet<string>>(new Set());
  const [answerError, setAnswerError] = useState<string | null>(null);
  // The latest time you can pick; refreshed on focus and every minute so it never falls behind.
  const [now, setNow] = useState(() => new Date());
  useFocusEffect(useCallback(() => setNow(new Date()), []));
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(timer);
  }, []);
  const eatenAt = resolvedEatenAt(tray, now);
  const mealType = resolvedMealType(tray, now);
  const totals = trayTotals(tray.items);
  const isEdit = tray.editingMealId !== null;
  const count = tray.items.length;
  // One item is not a meal: the title counts items instead of naming them.
  const title = isEdit ? 'Edit entry' : count > 0 ? `Ready to log · ${count} item${count === 1 ? '' : 's'}` : 'Log';

  // Close first, then clear, so the screen never shows an empty tray; refetch in the background.
  function finish() {
    router.back();
    dispatch({ type: 'clear' });
    void queryClient.invalidateQueries({ queryKey: ['meals'] });
    void queryClient.invalidateQueries({ queryKey: ['foods'] });
  }

  // Set synchronously on tap, so a quick double tap can't start a second save before the button disables.
  const saving = useRef(false);

  const save = useMutation({
    // The meal id is passed in, not read from the tray, so "Log as new" can save as new right after detaching.
    // The items are passed in too, so what was saved can be recorded on the captures they came from.
    mutationFn: ({ mealId, items }: { mealId: string | null; items: TrayItem[] }) => {
      // Resolve the time now, not at the last render, so a tray left open logs the current time.
      const at = new Date();
      return saveMeal({ mealId, eatenAt: resolvedEatenAt(tray, at), mealType: resolvedMealType(tray, at), items });
    },
    onSuccess: (savedId, { items }) => {
      void recordCaptureSaved(savedId, items);
      finish();
    },
    onError: (error) => {
      if (!isMealNotFound(error)) return;
      Alert.alert('This entry was deleted', 'You can log these items as new instead.', [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Log as new',
          onPress: () => {
            dispatch({ type: 'detach' });
            startSave(null);
          },
        },
      ]);
    },
    onSettled: () => {
      saving.current = false;
    },
  });

  function startSave(mealId: string | null) {
    if (saving.current) return;
    saving.current = true;
    save.mutate({ mealId, items: tray.items });
  }

  // Tapping an answer re-matches that one item from the database; Not sure only records the answer.
  async function answer(item: TrayItem, label: string) {
    setAnswerError(null);
    const choice = item.capture?.question?.answers.find((option) => option.label === label);
    if (label === NOT_SURE || !choice) {
      dispatch({ type: 'update', item: answerQuestion(item, label, []) });
      return;
    }
    setAnswering((keys) => new Set(keys).add(item.key));
    try {
      const found = await rematch(item, choice.detail || item.detail, choice.search_terms);
      const rerank = found.reranked ? { pick: found.pick } : undefined;
      dispatch({ type: 'update', item: answerQuestion(item, label, found.candidates, undefined, rerank) });
    } catch {
      // The answer is left unapplied, so the item never pairs the new answer with the old food.
      setAnswerError("Couldn't check the food database. Tap the answer again to retry.");
    } finally {
      setAnswering((keys) => {
        const next = new Set(keys);
        next.delete(item.key);
        return next;
      });
    }
  }

  const remove = useMutation({
    mutationFn: () => deleteMeal(tray.editingMealId!),
    onSuccess: finish,
  });

  const busy = save.isPending || remove.isPending;

  function confirmDelete() {
    Alert.alert('Delete this entry?', 'This cannot be undone.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => remove.mutate() },
    ]);
  }

  function cancelEdit() {
    dispatch({ type: 'clear' });
    router.back();
  }

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea}>
        <ScrollView contentContainerStyle={styles.content}>
          <View style={styles.header}>
            <Pressable accessibilityRole="button" onPress={() => router.back()}>
              <ThemedText type="linkPrimary">Close</ThemedText>
            </Pressable>
            {isEdit ? (
              <Pressable accessibilityRole="button" onPress={cancelEdit}>
                <ThemedText type="linkPrimary">Discard changes</ThemedText>
              </Pressable>
            ) : tray.items.length > 0 ? (
              <Pressable accessibilityRole="button" onPress={() => dispatch({ type: 'clear' })}>
                <ThemedText type="linkPrimary">Clear</ThemedText>
              </Pressable>
            ) : null}
          </View>

          <ThemedText type="subtitle">{title}</ThemedText>

          {tray.items.length === 0 ? (
            <ThemedText themeColor="textSecondary">Nothing here yet. Add foods from the Log tab.</ThemedText>
          ) : null}

          {tray.items.map((item) => (
            <TrayItemRow
              key={item.key}
              item={item}
              busy={busy}
              answering={answering.has(item.key)}
              onEdit={setEditing}
              onRemove={(key) => dispatch({ type: 'remove', key })}
              onAnswer={(target, label) => void answer(target, label)}
              onChangeMatch={setMatching}
              onScanLabel={(key) => router.push({ pathname: '/scan-packaging', params: { replace: key } })}
            />
          ))}
          {answerError ? <ThemedText style={styles.error}>{answerError}</ThemedText> : null}

          <View style={styles.block}>
            <ThemedText type="smallBold">Time eaten</ThemedText>
            {/* iOS only for now: Android needs DateTimePickerAndroid.open before Android ships. */}
            <DateTimePicker
              value={eatenAt}
              mode="datetime"
              display="compact"
              maximumDate={now}
              onChange={(_, date) => {
                if (date) dispatch({ type: 'setEatenAt', eatenAt: date.toISOString() });
              }}
            />
          </View>

          <View style={styles.block}>
            <ThemedText type="smallBold">Label</ThemedText>
            <View style={styles.chips}>
              {MEAL_TYPES.map((type) => (
                <Chip
                  key={type}
                  label={capitalize(type)}
                  selected={mealType === type}
                  onPress={() => dispatch({ type: 'setMealType', mealType: type })}
                />
              ))}
            </View>
          </View>

          <ThemedView type="backgroundElement" style={styles.summary}>
            <ThemedText type="smallBold">{Math.round(totals.kcal)} kcal</ThemedText>
            <ThemedText themeColor="textSecondary">
              {totals.protein_g} g protein · {totals.carbs_g} g carbs · {totals.fat_g} g fat
            </ThemedText>
          </ThemedView>

          {/* A deleted entry gets an alert instead. */}
          {save.isError && !isMealNotFound(save.error) ? (
            <ThemedText style={styles.error}>{save.error.message}</ThemedText>
          ) : null}
          {remove.isError ? <ThemedText style={styles.error}>{remove.error.message}</ThemedText> : null}

          <Button
            label={save.isPending ? 'Saving…' : isEdit ? 'Save changes' : 'Log'}
            // Not while an answer is re-matched, so a meal is never saved halfway through one.
            disabled={tray.items.length === 0 || busy || answering.size > 0}
            onPress={() => startSave(tray.editingMealId)}
          />
          {isEdit ? (
            <Button
              label={remove.isPending ? 'Deleting…' : 'Delete'}
              kind="secondary"
              disabled={busy}
              onPress={confirmDelete}
            />
          ) : null}
        </ScrollView>
      </SafeAreaView>

      <PortionSheet
        food={editing ? trayItemAsFood(editing) : null}
        // A tray item without a database food has no named portions to fetch.
        fetchPortions={hasFood(editing)}
        initial={editing ? { amount: editing.amount, portionLabel: editing.portionLabel, key: editing.key, enteredAs: editing.enteredAs } : null}
        onClose={() => setEditing(null)}
        onDone={(item) => {
          // Property reads live in keepOrigin, outside the component: the React Compiler would
          // otherwise read `editing.foodId` during render, where `editing` is often null.
          if (editing) dispatch({ type: 'update', item: keepOrigin(item, editing) });
          setEditing(null);
        }}
      />
      <MatchSheet
        item={matching}
        onClose={() => setMatching(null)}
        onPick={(food) => {
          // withMatch lives outside the component, so the React Compiler never reads `matching` during render.
          if (matching) dispatch({ type: 'update', item: withMatch(matching, food) });
          setMatching(null);
        }}
      />
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  safeArea: { flex: 1 },
  content: { padding: Spacing.four, gap: Spacing.three },
  header: { flexDirection: 'row', justifyContent: 'space-between' },
  block: { gap: Spacing.two, alignItems: 'flex-start' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  summary: { padding: Spacing.three, borderRadius: Spacing.three, gap: Spacing.one },
  error: { color: '#D92D20' },
});
