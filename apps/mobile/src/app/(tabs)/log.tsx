import { trayItemFromLogged, type Food, type TrayItem } from '@hh/shared';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Alert, FlatList, Keyboard, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/button';
import { Chip } from '@/components/chip';
import { FoodRow } from '@/components/food-row';
import { MealRow } from '@/components/meal-row';
import { PortionSheet } from '@/components/portion-sheet';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { TRAY_BAR_HEIGHT, TrayBar, useTrayBarBottom } from '@/components/tray-bar';
import { Spacing } from '@/constants/theme';
import { newTrayKey, useTray } from '@/ctx/tray';
import { useTheme } from '@/hooks/use-theme';
import { labelPhotoUrls, recentFoods, searchFoods, type RecentFood } from '@/lib/foods';
import { recentMeals, type Meal } from '@/lib/meals';
import { mixRecents, pastMeals } from '@/lib/recents';
import { useDebounced } from '@/lib/use-debounced';

const MIN_QUERY_LENGTH = 2;
const RECENTS_TABS = [
  { value: 'all', label: 'All' },
  { value: 'items', label: 'Items' },
  { value: 'meals', label: 'Meals' },
] as const;
type RecentsTab = (typeof RECENTS_TABS)[number]['value'];

type Initial = { amount: number; portionLabel: string | null };
type Selected = { food: Food; initial: Initial | null };
type Row = { kind: 'search'; food: Food } | { kind: 'recent'; food: RecentFood } | { kind: 'meal'; meal: Meal };

export default function LogScreen() {
  const theme = useTheme();
  const { tray, dispatch } = useTray();
  const trayBarBottom = useTrayBarBottom();
  const [text, setText] = useState('');
  const [selected, setSelected] = useState<Selected | null>(null);
  const [justAdded, setJustAdded] = useState<string | null>(null);
  const [recents, setRecents] = useState<RecentsTab>('all');

  // "Added … to this meal." goes stale once the tray is logged or cleared, or you leave this screen.
  const trayEmpty = tray.items.length === 0;
  useEffect(() => {
    if (trayEmpty) setJustAdded(null);
  }, [trayEmpty]);
  useFocusEffect(
    useCallback(
      () => () => {
        setJustAdded(null);
        Keyboard.dismiss(); // a search box left focused would swallow the next tap, tab bar included
      },
      [],
    ),
  );

  /** Opens another screen, first dropping the keyboard and the search box's focus. */
  function go(href: Parameters<typeof router.push>[0]) {
    Keyboard.dismiss();
    router.push(href);
  }

  const query = useDebounced(text.trim(), 250);
  const searching = query.length >= MIN_QUERY_LENGTH;

  const results = useQuery({
    queryKey: ['foods', 'search', query],
    queryFn: () => searchFoods(query),
    enabled: searching,
    // Keep showing the last results while the next search runs, instead of flashing "Searching…".
    placeholderData: keepPreviousData,
  });
  const foods = useQuery({ queryKey: ['foods', 'recent'], queryFn: recentFoods });
  const meals = useQuery({ queryKey: ['meals', 'recent'], queryFn: () => recentMeals(), enabled: recents !== 'items' });
  const multiItemMeals = pastMeals(meals.data ?? []);

  // One list, whatever it shows, so the search box in its header keeps focus when the mode changes.
  let rows: Row[];
  let shown: (typeof results | typeof foods | typeof meals)[];
  if (searching) {
    shown = [results];
    rows = (results.data ?? []).map((food) => ({ kind: 'search', food }));
  } else if (recents === 'items') {
    shown = [foods];
    rows = (foods.data ?? []).map((food) => ({ kind: 'recent', food }));
  } else if (recents === 'meals') {
    shown = [meals];
    rows = multiItemMeals.map((meal) => ({ kind: 'meal', meal }));
  } else {
    shown = [foods, meals];
    // Wait for both, so meals don't pop in and reshuffle the foods already on screen.
    rows =
      foods.isPending || meals.isPending
        ? []
        : mixRecents(foods.data ?? [], multiItemMeals).map((entry) =>
            entry.kind === 'food' ? { kind: 'recent', food: entry.food } : entry,
          );
  }
  const failed = shown.find((query) => query.isError)?.error ?? null;
  const pending = shown.some((query) => query.isPending);

  // Short-lived links to the label photos of the foods on screen; links last an hour.
  const photoPaths = rows
    .flatMap((row) => (row.kind !== 'meal' && row.food.label_photo_path ? [row.food.label_photo_path] : []))
    .sort();
  const photos = useQuery({
    queryKey: ['foods', 'label-urls', photoPaths],
    queryFn: () => labelPhotoUrls(photoPaths),
    enabled: photoPaths.length > 0,
    staleTime: 50 * 60 * 1000,
    placeholderData: keepPreviousData,
  });

  function onDone(item: TrayItem) {
    dispatch({ type: 'add', items: [item] });
    setSelected(null);
    setText('');
    setJustAdded(item.name);
  }

  /** Adds an exact copy of a past meal's items to the tray, then opens the tray. */
  function relog(meal: Meal) {
    setJustAdded(null);
    if (meal.id === tray.editingMealId) {
      go('/tray'); // the tray already holds this meal
      return;
    }
    const addAndOpen = () => {
      dispatch({ type: 'add', items: meal.meal_items.map((item) => trayItemFromLogged(item, newTrayKey())) });
      go('/tray');
    };
    if (!tray.editingMealId) return addAndOpen();
    Alert.alert("You're editing a meal", 'Add these items to it, or drop your unsaved changes and log them as a new meal.', [
      { text: 'Add to it', onPress: addAndOpen },
      {
        text: 'Start a new meal',
        onPress: () => {
          dispatch({ type: 'clear' });
          addAndOpen();
        },
      },
      { text: 'Cancel', style: 'cancel' },
    ]);
  }

  let emptyMessage: string | null = null;
  // While a new search runs, the last results stand in (placeholder data); an empty stand-in is not a "no match".
  const waitingOnSearch = searching && results.isPlaceholderData && rows.length === 0;
  const noMatch = searching && results.isSuccess && !results.isPlaceholderData && rows.length === 0;
  if (failed) {
    emptyMessage = failed.message;
  } else if (pending || waitingOnSearch) {
    emptyMessage = searching ? 'Searching…' : 'Loading…';
  } else if (rows.length === 0) {
    if (searching) emptyMessage = `No match for "${query}".`;
    else if (recents === 'items') emptyMessage = 'Foods you log or create show up here.';
    else if (recents === 'meals') emptyMessage = 'Meals of two or more items you log show up here.';
    else emptyMessage = 'Foods and meals you log show up here.';
  }

  const header = (
    <View style={styles.header}>
      <ThemedText type="subtitle">Log</ThemedText>
      <TextInput
        style={[styles.input, { color: theme.text, backgroundColor: theme.backgroundElement }]}
        value={text}
        onChangeText={(next) => {
          setText(next);
          setJustAdded(null);
        }}
        placeholder="Search foods"
        placeholderTextColor={theme.textSecondary}
        autoCapitalize="none"
        autoCorrect={false}
        clearButtonMode="while-editing"
        returnKeyType="search"
        accessibilityLabel="Search foods"
      />
      {justAdded ? <ThemedText themeColor="textSecondary">Added {justAdded} to this meal.</ThemedText> : null}

      {!searching ? (
        <>
          <View style={styles.options}>
            <View style={styles.option}>
              <Button label="Scan packaging" kind="secondary" onPress={() => go('/scan-packaging')} />
            </View>
            <View style={styles.option}>
              <Button label="Photo of meal" kind="secondary" onPress={() => go('/capture')} />
            </View>
            <View style={styles.option}>
              <Button label="Manual entry" kind="secondary" onPress={() => go('/food-new')} />
            </View>
          </View>

          <View style={styles.block}>
            <ThemedText type="smallBold">Recents</ThemedText>
            <View style={styles.chips} accessibilityRole="tablist">
              {RECENTS_TABS.map((tab) => (
                <Chip
                  key={tab.value}
                  label={tab.label}
                  role="tab"
                  selected={recents === tab.value}
                  onPress={() => setRecents(tab.value)}
                />
              ))}
            </View>
          </View>
        </>
      ) : null}

      {emptyMessage ? <ThemedText themeColor="textSecondary">{emptyMessage}</ThemedText> : null}
      {noMatch ? (
        <View style={styles.options}>
          <View style={styles.option}>
            <Button label="Scan packaging" kind="secondary" onPress={() => go('/scan-packaging')} />
          </View>
          <View style={styles.option}>
            <Button label="Photo of meal" kind="secondary" onPress={() => go('/capture')} />
          </View>
          <View style={styles.option}>
            <Button label="Create a food" kind="secondary" onPress={() => go('/food-new')} />
          </View>
        </View>
      ) : null}
    </View>
  );

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
        <FlatList
          data={rows}
          keyExtractor={(row) => (row.kind === 'meal' ? `meal:${row.meal.id}` : `${row.kind}:${row.food.id}`)}
          keyboardShouldPersistTaps="handled"
          // Clear the floating tray bar: its offset from the bottom, its height, and a gap above it.
          contentContainerStyle={[styles.content, { paddingBottom: trayBarBottom + TRAY_BAR_HEIGHT + Spacing.four }]}
          ListHeaderComponent={header}
          renderItem={({ item: row }) => {
            if (row.kind === 'meal') return <MealRow meal={row.meal} onPress={() => relog(row.meal)} />;
            const { food } = row;
            return (
              <FoodRow
                food={food}
                thumbnailUri={food.label_photo_path ? photos.data?.[food.label_photo_path] : undefined}
                onPress={() => {
                  Keyboard.dismiss();
                  setSelected({
                    food,
                    initial:
                      row.kind === 'recent' && row.food.last_amount
                        ? { amount: row.food.last_amount, portionLabel: row.food.last_portion_label }
                        : null,
                  });
                }}
              />
            );
          }}
          ItemSeparatorComponent={() => <View style={styles.separator} />}
        />
      </SafeAreaView>
      <TrayBar />
      <PortionSheet
        food={selected?.food ?? null}
        initial={selected?.initial ?? null}
        onClose={() => setSelected(null)}
        onDone={onDone}
      />
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  safeArea: { flex: 1 },
  content: { padding: Spacing.four },
  header: { gap: Spacing.three, marginBottom: Spacing.three },
  input: { padding: Spacing.three, borderRadius: Spacing.three, fontSize: 16 },
  // The option buttons share a row and wrap onto the next line on narrow phones.
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  option: { flexGrow: 1 },
  block: { gap: Spacing.two },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  separator: { height: Spacing.two },
});
