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
import { Alert, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button } from '@/components/button';
import { Chip } from '@/components/chip';
import { MatchSheet } from '@/components/match-sheet';
import { NutrientSummary } from '@/components/nutrient-summary';
import { ItemEditSheet } from '@/components/portion-sheet';
import { SheetHeader } from '@/components/sheet-header';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { TrayItemRow } from '@/components/tray-item-row';
import { TextLink } from '@/components/workout/exercise-choices';
import { Radius, Spacing } from '@/constants/theme';
import { useEarlier } from '@/ctx/earlier';
import { useTray } from '@/ctx/tray';
import { useLargeText } from '@/hooks/use-large-text';
import { useTheme } from '@/hooks/use-theme';
import { recordCaptureSaved } from '@/lib/captures';
import { rematch } from '@/lib/match';
import { deleteMeal, isMealNotFound, saveMeal } from '@/lib/meals';

const MEAL_TYPES: MealType[] = ['breakfast', 'lunch', 'dinner', 'snack'];
const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

export default function TrayScreen() {
  const queryClient = useQueryClient();
  const { tray, dispatch } = useTray();
  const { offer } = useEarlier();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const largeText = useLargeText();
  const { fontScale } = useWindowDimensions();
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
    mutationFn: async ({ mealId, items }: { mealId: string | null; items: TrayItem[] }) => {
      // Resolve the time now, not at the last render, so a tray left open logs the current time.
      const at = new Date();
      const eatenAt = resolvedEatenAt(tray, at);
      const id = await saveMeal({ mealId, eatenAt, mealType: resolvedMealType(tray, at), items });
      return { id, eatenAt };
    },
    onSuccess: (saved, { mealId, items }) => {
      void recordCaptureSaved(saved.id, items);
      finish();
      if (mealId === null) void offer(saved);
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
      <SafeAreaView style={styles.safeArea} edges={['left', 'right']}>
        <SheetHeader onClose={() => router.back()}>
          {isEdit ? (
            <TextLink label="Discard changes" onPress={cancelEdit} />
          ) : tray.items.length > 0 || tray.eatenAt ? (
            // Also on an empty tray with a time set, so that time can be dropped.
            <TextLink label="Clear" onPress={() => dispatch({ type: 'clear' })} />
          ) : null}
        </SheetHeader>
        <ScrollView contentContainerStyle={styles.content}>
          <ThemedText type="subtitle">{title}</ThemedText>

          {tray.items.length === 0 ? (
            <ThemedText themeColor="textSecondary">Nothing here yet. Add foods from the Food tab.</ThemedText>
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
          {answerError ? <ThemedText themeColor="danger">{answerError}</ThemedText> : null}

          {count > 0 ? <NutrientSummary nutrients={totals} /> : null}

          <ThemedView type="backgroundElement" style={[styles.time, largeText ? styles.timeStacked : null]}>
            <ThemedText>Time eaten</ThemedText>
            {/* iOS only for now: Android needs DateTimePickerAndroid.open before Android ships. */}
            <DateTimePicker
              // It measures itself once, so a new text size needs a new one.
              key={fontScale}
              value={eatenAt}
              mode="datetime"
              display="compact"
              maximumDate={now}
              onValueChange={(_, date) => dispatch({ type: 'setEatenAt', eatenAt: date.toISOString() })}
            />
          </ThemedView>

          <View style={styles.block}>
            <ThemedText type="smallBold">Log as</ThemedText>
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

          {isEdit ? (
            <Button
              label={remove.isPending ? 'Deleting…' : 'Delete entry'}
              kind="destructive"
              disabled={busy}
              onPress={confirmDelete}
            />
          ) : null}
        </ScrollView>

        {/* Below the scrolling content, so Log is in sight however many items there are. */}
        <View style={[styles.footer, { borderTopColor: theme.separator, paddingBottom: insets.bottom + Spacing.two }]}>
          {/* A deleted entry gets an alert instead. */}
          {save.isError && !isMealNotFound(save.error) ? (
            <ThemedText themeColor="danger">{save.error.message}</ThemedText>
          ) : null}
          {remove.isError ? <ThemedText themeColor="danger">{remove.error.message}</ThemedText> : null}
          <Button
            label={save.isPending ? 'Saving…' : isEdit ? 'Save changes' : 'Log'}
            // Not while an answer is re-matched, so a meal is never saved halfway through one.
            disabled={count === 0 || busy || answering.size > 0}
            onPress={() => startSave(tray.editingMealId)}
          />
        </View>
      </SafeAreaView>

      <ItemEditSheet
        item={editing}
        onClose={() => setEditing(null)}
        onDone={(item) => {
          // The sheet keeps the item's origin (or the AI's revision of it) itself.
          dispatch({ type: 'update', item });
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
  content: { padding: Spacing.four, paddingTop: Spacing.two, gap: Spacing.three },
  time: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: Spacing.two,
    paddingHorizontal: Spacing.three,
    borderRadius: Radius.card,
  },
  timeStacked: { flexDirection: 'column', alignItems: 'flex-start', gap: Spacing.two, paddingVertical: Spacing.three },
  block: { gap: Spacing.two },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  footer: {
    gap: Spacing.two,
    paddingHorizontal: Spacing.four,
    paddingTop: Spacing.two,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
});
