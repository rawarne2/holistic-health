import {
  itemNutrients,
  resolvedEatenAt,
  resolvedMealType,
  trayTotals,
  type Food,
  type MealType,
  type TrayItem,
} from '@hh/shared';
import DateTimePicker from '@react-native-community/datetimepicker';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/button';
import { PortionSheet } from '@/components/portion-sheet';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { useTray } from '@/ctx/tray';
import { deleteMeal, saveMeal } from '@/lib/meals';

const MEAL_TYPES: MealType[] = ['breakfast', 'lunch', 'dinner', 'snack'];
const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** A tray item as a food the portion sheet can edit. */
function asFood(item: TrayItem): Food {
  return {
    id: item.foodId ?? item.key,
    name: item.name,
    detail: item.detail,
    brand: item.brand,
    source: item.numbersFrom === 'database' ? 'usda_sr_legacy' : 'manual',
    basis_unit: item.basisUnit,
    ...item.per100,
    serving_label: null,
    serving_amount: null,
    label_photo_path: null,
    is_mine: false,
    times_logged: 0,
    last_logged_at: null,
  };
}

export default function TrayScreen() {
  const queryClient = useQueryClient();
  const { tray, dispatch } = useTray();
  const [editing, setEditing] = useState<TrayItem | null>(null);
  const now = new Date();
  const eatenAt = resolvedEatenAt(tray, now);
  const mealType = resolvedMealType(tray, now);
  const totals = trayTotals(tray.items);
  const isEdit = tray.editingMealId !== null;

  async function refresh() {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['meals'] }),
      queryClient.invalidateQueries({ queryKey: ['foods'] }),
    ]);
  }

  const save = useMutation({
    mutationFn: () => saveMeal({ mealId: tray.editingMealId, eatenAt, mealType, items: tray.items }),
    onSuccess: async () => {
      dispatch({ type: 'clear' });
      await refresh();
      router.back();
    },
  });

  const remove = useMutation({
    mutationFn: () => deleteMeal(tray.editingMealId!),
    onSuccess: async () => {
      dispatch({ type: 'clear' });
      await refresh();
      router.back();
    },
  });

  function confirmDelete() {
    Alert.alert('Delete this meal?', 'This cannot be undone.', [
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

          <ThemedText type="subtitle">{isEdit ? 'Edit meal' : 'This meal'}</ThemedText>

          {tray.items.length === 0 ? (
            <ThemedText themeColor="textSecondary">Nothing here yet. Add foods from the Log tab.</ThemedText>
          ) : null}

          {tray.items.map((item) => (
            <ThemedView key={item.key} type="backgroundElement" style={styles.item}>
              <Pressable accessibilityRole="button" style={styles.itemText} onPress={() => setEditing(item)}>
                <ThemedText type="smallBold">{item.name}</ThemedText>
                <ThemedText type="small" themeColor="textSecondary">
                  {item.portionLabel}
                  {item.numbersFrom === 'estimate' ? ' · estimated' : ''}
                </ThemedText>
              </Pressable>
              <ThemedText type="smallBold">{Math.round(itemNutrients(item).kcal)} kcal</ThemedText>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Remove ${item.name}`}
                onPress={() => dispatch({ type: 'remove', key: item.key })}>
                <ThemedText type="linkPrimary">Remove</ThemedText>
              </Pressable>
            </ThemedView>
          ))}

          <View style={styles.block}>
            <ThemedText type="smallBold">Time eaten</ThemedText>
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
            <ThemedText type="smallBold">Meal</ThemedText>
            <View style={styles.chips}>
              {MEAL_TYPES.map((type) => (
                <Pressable
                  key={type}
                  accessibilityRole="button"
                  accessibilityState={{ selected: mealType === type }}
                  onPress={() => dispatch({ type: 'setMealType', mealType: type })}>
                  <ThemedView type={mealType === type ? 'backgroundSelected' : 'backgroundElement'} style={styles.chip}>
                    <ThemedText type={mealType === type ? 'smallBold' : 'small'}>{capitalize(type)}</ThemedText>
                  </ThemedView>
                </Pressable>
              ))}
            </View>
          </View>

          <ThemedView type="backgroundElement" style={styles.summary}>
            <ThemedText type="smallBold">{Math.round(totals.kcal)} kcal</ThemedText>
            <ThemedText themeColor="textSecondary">
              {totals.protein_g} g protein · {totals.carbs_g} g carbs · {totals.fat_g} g fat
            </ThemedText>
          </ThemedView>

          {save.isError ? <ThemedText style={styles.error}>{save.error.message}</ThemedText> : null}
          {remove.isError ? <ThemedText style={styles.error}>{remove.error.message}</ThemedText> : null}

          <Button
            label={save.isPending ? 'Saving…' : isEdit ? 'Save changes' : 'Log meal'}
            disabled={tray.items.length === 0 || save.isPending}
            onPress={() => save.mutate()}
          />
          {isEdit ? <Button label="Delete meal" kind="secondary" onPress={confirmDelete} /> : null}
        </ScrollView>
      </SafeAreaView>

      <PortionSheet
        food={editing ? asFood(editing) : null}
        initial={editing ? { amount: editing.amount, portionLabel: editing.portionLabel, key: editing.key } : null}
        onClose={() => setEditing(null)}
        onDone={(item) => {
          // Keep where the numbers came from; the sheet only changes the amount and label.
          dispatch({ type: 'update', item: { ...item, foodId: editing!.foodId, numbersFrom: editing!.numbersFrom } });
          setEditing(null);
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
  item: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, padding: Spacing.three, borderRadius: Spacing.three },
  itemText: { flex: 1 },
  block: { gap: Spacing.two, alignItems: 'flex-start' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  chip: { paddingVertical: Spacing.two, paddingHorizontal: Spacing.three, borderRadius: Spacing.four },
  summary: { padding: Spacing.three, borderRadius: Spacing.three, gap: Spacing.one },
  error: { color: '#D92D20' },
});
