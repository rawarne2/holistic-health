import { inWeightLimits, parseWeight, weightIn, type WeightEntry, type WeightUnit } from '@hh/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { AccessibilityInfo, Alert, Keyboard, Pressable, ScrollView, StyleSheet, View, type ScrollViewInstance } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/button';
import { DayHeader } from '@/components/day/day-header';
import { NumberField } from '@/components/targets/number-field';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Radius, Spacing } from '@/constants/theme';
import { useQuietHours } from '@/hooks/use-quiet-hours';
import { dayFromKey, dayKey, dayName, dayTitle, isToday } from '@/lib/day';
import { unitsQuery } from '@/lib/targets';
import { limitsText, UNIT_WORDS, weightText, weightUnit } from '@/lib/weight-text';
import { deleteWeight, saveWeight, weightsQuery } from '@/lib/weights';

/** Past weights listed at first, and with each "Show more". */
const LISTED = 14;
const MORE = 60;

/** Log, change or delete the weight of any day up to today. */
export default function WeightScreen() {
  const quiet = useQuietHours();
  const weights = useQuery(weightsQuery);
  const units = useQuery(unitsQuery);
  const error = weights.error ?? units.error;

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.container}>
        <View style={styles.header}>
          <Pressable accessibilityRole="button" onPress={() => router.back()}>
            <ThemedText type="linkPrimary">Close</ThemedText>
          </Pressable>
        </View>
        {quiet ? (
          // Only when opened by a link: the card that leads here is hidden then too.
          <ThemedText style={styles.content}>There&apos;s nothing to show here right now.</ThemedText>
        ) : quiet === false && weights.data && units.data ? (
          <Weights saved={weights.data} unit={weightUnit(units.data)} />
        ) : error ? (
          <View style={styles.content}>
            <ThemedText themeColor="danger">{error.message}</ThemedText>
            <Button
              label="Try again"
              kind="secondary"
              onPress={() => {
                if (weights.isError) void weights.refetch();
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

/** `saved` is every weight, newest first. */
function Weights({ saved, unit }: { saved: WeightEntry[]; unit: WeightUnit }) {
  const [date, setDate] = useState(() => new Date());
  const [listed, setListed] = useState(LISTED);
  const scroll = useRef<ScrollViewInstance>(null);
  const day = dayKey(date);

  function edit(entry: WeightEntry) {
    Keyboard.dismiss();
    setDate(dayFromKey(entry.day));
    scroll.current?.scrollTo({ y: 0 });
  }

  return (
    <ScrollView
      ref={scroll}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      // The number pad has no Done key, so a drag closes it.
      keyboardDismissMode="on-drag"
      automaticallyAdjustKeyboardInsets>
      <ThemedText type="heading" accessibilityRole="header">
        Body weight
      </ThemedText>
      <DayHeader date={date} onChangeDate={setDate} />
      {/* A new form for each day, filled in with what is saved for it. */}
      <DayWeight key={day} day={day} entry={saved.find((other) => other.day === day) ?? null} unit={unit} />

      {saved.length > 0 ? (
        <ThemedView type="backgroundElement" style={styles.card}>
          <ThemedText type="heading">Logged</ThemedText>
          {saved.slice(0, listed).map((entry) => {
            const title = dayTitle(dayFromKey(entry.day));
            return (
              <Pressable
                key={entry.day}
                accessibilityRole="button"
                accessibilityLabel={`${title}, ${weightIn(entry.weight_kg, unit)} ${UNIT_WORDS[unit]}`}
                accessibilityHint="Opens it above to change or delete"
                onPress={() => edit(entry)}
                style={({ pressed }) => [styles.row, pressed ? styles.pressed : null]}>
                <ThemedText>{title}</ThemedText>
                <ThemedText type="smallBold">{weightText(entry.weight_kg, unit)}</ThemedText>
              </Pressable>
            );
          })}
          {saved.length > listed ? <Button label="Show more" kind="secondary" onPress={() => setListed(listed + MORE)} /> : null}
        </ThemedView>
      ) : null}
    </ScrollView>
  );
}

type DayWeightProps = { day: string; entry: WeightEntry | null; unit: WeightUnit };

/** The weight of one day. One a day: saving again replaces it. */
function DayWeight({ day, entry, unit }: DayWeightProps) {
  const queryClient = useQueryClient();
  const shown = entry ? String(weightIn(entry.weight_kg, unit)) : '';
  const [text, setText] = useState(shown);
  const [message, setMessage] = useState<string | null>(null);

  /** Puts the change in the cache at once, so the list and the card never show the old one, then refreshes it. */
  function update(change: (others: WeightEntry[]) => WeightEntry[]) {
    queryClient.setQueryData(weightsQuery.queryKey, (rows: WeightEntry[] | undefined) =>
      change((rows ?? []).filter((row) => row.day !== day)).sort((a, b) => b.day.localeCompare(a.day)),
    );
    void queryClient.invalidateQueries({ queryKey: weightsQuery.queryKey });
  }

  // Set synchronously on tap, so a quick double tap saves once.
  const saving = useRef(false);
  const save = useMutation({
    mutationFn: saveWeight,
    onSuccess: (_, saved) => update((others) => [...others, saved]),
    onSettled: () => {
      saving.current = false;
    },
  });
  const remove = useMutation({ mutationFn: () => deleteWeight(day), onSuccess: () => update((others) => others) });
  const busy = save.isPending || remove.isPending;
  const failure = save.error ?? remove.error;

  function type(next: string) {
    // The field sends its text again when it loses focus.
    if (next === text) return;
    setText(next);
    setMessage(null);
  }

  function saveNow() {
    if (saving.current) return;
    const weight_kg = parseWeight(text, unit);
    if (weight_kg === null || !inWeightLimits(weight_kg)) {
      setMessage(limitsText(unit));
      AccessibilityInfo.announceForAccessibility(limitsText(unit));
      return;
    }
    saving.current = true;
    remove.reset();
    save.mutate(
      { day, weight_kg },
      {
        onSuccess: () => {
          // Today is the usual one, and done. A past day stays open, for adding or correcting several.
          if (isToday(dayFromKey(day))) return router.back();
          setText(String(weightIn(weight_kg, unit)));
          setMessage('Saved.');
          AccessibilityInfo.announceForAccessibility('Saved');
        },
      },
    );
  }

  function confirmDelete() {
    Alert.alert('Delete this weight?', `${dayName(dayFromKey(day))}, ${shown} ${unit}`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          save.reset();
          remove.mutate(undefined, {
            onSuccess: () => {
              setText('');
              setMessage(null);
            },
          });
        },
      },
    ]);
  }

  return (
    <View style={styles.form}>
      <View style={styles.field}>
        <NumberField
          label={`Weight in ${UNIT_WORDS[unit]}`}
          value={text}
          onChangeText={type}
          decimal
          selectTextOnFocus
        />
      </View>
      {message ? <ThemedText>{message}</ThemedText> : null}
      {failure ? <ThemedText themeColor="danger">{failure.message}</ThemedText> : null}
      {/* Unchanged text is never saved: shown in the other unit it is rounded, and would change what was typed. */}
      <Button label={save.isPending ? 'Saving…' : 'Save'} disabled={busy || text.trim() === '' || text === shown} onPress={saveNow} />
      {entry ? (
        <Button label={remove.isPending ? 'Deleting…' : 'Delete'} kind="destructive" disabled={busy} onPress={confirmDelete} />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { flexDirection: 'row', paddingHorizontal: Spacing.four, paddingTop: Spacing.three },
  content: { padding: Spacing.four, gap: Spacing.four },
  form: { gap: Spacing.three },
  field: { flexDirection: 'row' },
  card: { padding: Spacing.three, borderRadius: Radius.card, gap: Spacing.one },
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    columnGap: Spacing.two,
    minHeight: 44,
  },
  pressed: { opacity: 0.5 },
});
