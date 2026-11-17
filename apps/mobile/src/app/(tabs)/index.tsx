import { sumNutrients } from '@hh/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/button';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { BottomTabInset, Spacing } from '@/constants/theme';
import { dayKey } from '@/lib/day';
import { deleteMeal, mealsForDay, type Meal } from '@/lib/meals';

const UNDO_MS = 5000;

const timeOf = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

export default function TodayScreen() {
  const queryClient = useQueryClient();
  const today = dayKey(new Date());
  const meals = useQuery({ queryKey: ['meals', today], queryFn: () => mealsForDay(new Date()) });

  // A deleted meal disappears at once but is only removed for real after the undo window.
  const [pendingDelete, setPendingDelete] = useState<Meal | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  async function removeForReal(meal: Meal) {
    try {
      await deleteMeal(meal.id);
    } catch (error) {
      setDeleteError(error instanceof Error ? error.message : 'Could not delete that meal.');
    }
    setPendingDelete((current) => (current?.id === meal.id ? null : current));
    await queryClient.invalidateQueries({ queryKey: ['meals'] });
    await queryClient.invalidateQueries({ queryKey: ['foods'] });
  }

  function startDelete(meal: Meal) {
    setDeleteError(null);
    if (timer.current) clearTimeout(timer.current);
    if (pendingDelete) void removeForReal(pendingDelete); // only one undo at a time
    setPendingDelete(meal);
    timer.current = setTimeout(() => void removeForReal(meal), UNDO_MS);
  }

  function undoDelete() {
    if (timer.current) clearTimeout(timer.current);
    setPendingDelete(null);
  }

  const visible = (meals.data ?? []).filter((meal) => meal.id !== pendingDelete?.id);
  const totals = sumNutrients(visible.flatMap((meal) => meal.meal_items));

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
        <ScrollView contentContainerStyle={styles.content}>
          <ThemedText type="subtitle">Today</ThemedText>

          <ThemedView type="backgroundElement" style={styles.card}>
            <ThemedText type="title">{Math.round(totals.kcal)}</ThemedText>
            <ThemedText themeColor="textSecondary">calories eaten</ThemedText>
            <ThemedText>
              {Math.round(totals.protein_g)} g protein · {Math.round(totals.carbs_g)} g carbs · {Math.round(totals.fat_g)} g fat
            </ThemedText>
          </ThemedView>

          {pendingDelete ? (
            <ThemedView type="backgroundElement" style={styles.undo}>
              <ThemedText>Meal deleted.</ThemedText>
              <Pressable accessibilityRole="button" onPress={undoDelete}>
                <ThemedText type="linkPrimary">Undo</ThemedText>
              </Pressable>
            </ThemedView>
          ) : null}
          {deleteError ? <ThemedText style={styles.error}>{deleteError}</ThemedText> : null}
          {meals.isError ? <ThemedText style={styles.error}>{meals.error.message}</ThemedText> : null}

          {meals.isPending ? <ThemedText themeColor="textSecondary">Loading…</ThemedText> : null}
          {meals.isSuccess && visible.length === 0 ? (
            <View style={styles.empty}>
              <ThemedText themeColor="textSecondary">Nothing logged yet.</ThemedText>
              <Button label="Log a food" onPress={() => router.navigate('/log')} />
            </View>
          ) : null}

          {visible.map((meal) => (
            <ThemedView key={meal.id} type="backgroundElement" style={styles.card}>
              <View style={styles.mealHeader}>
                <ThemedText type="smallBold">
                  {capitalize(meal.meal_type)} · {timeOf(meal.eaten_at)}
                </ThemedText>
                <Pressable accessibilityRole="button" accessibilityLabel={`Delete ${meal.meal_type}`} onPress={() => startDelete(meal)}>
                  <ThemedText type="linkPrimary">Delete</ThemedText>
                </Pressable>
              </View>
              {meal.meal_items.map((item) => (
                <View key={item.id} style={styles.item}>
                  <View style={styles.itemText}>
                    <ThemedText>{item.name}</ThemedText>
                    <ThemedText type="small" themeColor="textSecondary">
                      {[item.detail, item.portion_label].filter(Boolean).join(' · ')}
                      {item.numbers_from === 'estimate' ? ' · estimated' : ''}
                    </ThemedText>
                  </View>
                  <ThemedText type="smallBold">{Math.round(item.kcal)} kcal</ThemedText>
                </View>
              ))}
            </ThemedView>
          ))}
        </ScrollView>
      </SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  safeArea: { flex: 1 },
  content: { padding: Spacing.four, paddingBottom: BottomTabInset + Spacing.four, gap: Spacing.three },
  card: { padding: Spacing.three, borderRadius: Spacing.three, gap: Spacing.two },
  undo: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: Spacing.three,
    borderRadius: Spacing.three,
  },
  empty: { gap: Spacing.three },
  mealHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  item: { flexDirection: 'row', justifyContent: 'space-between', gap: Spacing.three },
  itemText: { flex: 1 },
  error: { color: '#D92D20' },
});
