import { trayItemFromLogged, type Food, type MealType, type TrayItem } from '@hh/shared';
import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { FlatList, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/button';
import { Chip } from '@/components/chip';
import { FoodRow } from '@/components/food-row';
import { MealRow } from '@/components/meal-row';
import { PortionSheet } from '@/components/portion-sheet';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { TrayBar } from '@/components/tray-bar';
import { BottomTabInset, Spacing } from '@/constants/theme';
import { newTrayKey, useTray } from '@/ctx/tray';
import { useTheme } from '@/hooks/use-theme';
import { labelPhotoUrls, recentFoods, searchFoods, type RecentFood } from '@/lib/foods';
import { recentMeals, type Meal } from '@/lib/meals';
import { useDebounced } from '@/lib/use-debounced';

const MIN_QUERY_LENGTH = 2;
/** Room under the list so the tray bar never covers the last row. */
const TRAY_BAR_ROOM = 56;
const MEAL_FILTERS: (MealType | 'all')[] = ['all', 'breakfast', 'lunch', 'dinner', 'snack'];
const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

type Initial = { amount: number; portionLabel: string | null };
type Selected = { food: Food; initial: Initial | null };
type Row = { kind: 'search'; food: Food } | { kind: 'recent'; food: RecentFood } | { kind: 'meal'; meal: Meal };

export default function LogScreen() {
  const theme = useTheme();
  const { dispatch } = useTray();
  const [text, setText] = useState('');
  const [selected, setSelected] = useState<Selected | null>(null);
  const [justAdded, setJustAdded] = useState<string | null>(null);
  const [recents, setRecents] = useState<'foods' | 'meals'>('foods');
  const [mealFilter, setMealFilter] = useState<MealType | 'all'>('all');

  const query = useDebounced(text.trim(), 250);
  const searching = query.length >= MIN_QUERY_LENGTH;

  const results = useQuery({
    queryKey: ['foods', 'search', query],
    queryFn: () => searchFoods(query),
    enabled: searching,
  });
  const foods = useQuery({ queryKey: ['foods', 'recent'], queryFn: recentFoods });
  const meals = useQuery({ queryKey: ['meals', 'recent'], queryFn: () => recentMeals(), enabled: recents === 'meals' });

  // One list, whatever it shows, so the search box in its header keeps focus when the mode changes.
  let rows: Row[];
  let active: typeof results | typeof foods | typeof meals;
  if (searching) {
    active = results;
    rows = (results.data ?? []).map((food) => ({ kind: 'search', food }));
  } else if (recents === 'foods') {
    active = foods;
    rows = (foods.data ?? []).map((food) => ({ kind: 'recent', food }));
  } else {
    active = meals;
    rows = (meals.data ?? [])
      .filter((meal) => mealFilter === 'all' || meal.meal_type === mealFilter)
      .map((meal) => ({ kind: 'meal', meal }));
  }

  // Short-lived links to the label photos of the foods on screen; links last an hour.
  const photoPaths = rows
    .flatMap((row) => (row.kind !== 'meal' && row.food.label_photo_path ? [row.food.label_photo_path] : []))
    .sort();
  const photos = useQuery({
    queryKey: ['foods', 'label-urls', photoPaths],
    queryFn: () => labelPhotoUrls(photoPaths),
    enabled: photoPaths.length > 0,
    staleTime: 50 * 60 * 1000,
  });

  function onDone(item: TrayItem) {
    dispatch({ type: 'add', items: [item] });
    setSelected(null);
    setText('');
    setJustAdded(item.name);
  }

  /** Adds an exact copy of a past meal's items to the tray, then opens the tray. */
  function relog(meal: Meal) {
    dispatch({ type: 'add', items: meal.meal_items.map((item) => trayItemFromLogged(item, newTrayKey())) });
    setJustAdded(null);
    router.push('/tray');
  }

  let emptyMessage: string | null = null;
  const noMatch = searching && results.isSuccess && rows.length === 0;
  if (active.isError) {
    emptyMessage = active.error.message;
  } else if (active.isPending) {
    emptyMessage = searching ? 'Searching…' : 'Loading…';
  } else if (rows.length === 0) {
    if (searching) emptyMessage = `No match for "${query}".`;
    else if (recents === 'foods') emptyMessage = 'Foods you log or create show up here.';
    else if (mealFilter === 'all') emptyMessage = 'Meals you log show up here.';
    else emptyMessage = `No ${mealFilter} meals yet.`;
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
              <Button label="Scan packaging" kind="secondary" onPress={() => router.push('/scan-packaging')} />
            </View>
            <View style={styles.option}>
              <Button label="Photo of meal" kind="secondary" onPress={() => router.push('/capture')} />
            </View>
            <View style={styles.option}>
              <Button label="Manual entry" kind="secondary" onPress={() => router.push('/food-new')} />
            </View>
          </View>

          <View style={styles.block}>
            <ThemedText type="smallBold">Recents</ThemedText>
            <View style={styles.chips}>
              <Chip label="Foods" selected={recents === 'foods'} onPress={() => setRecents('foods')} />
              <Chip label="Meals" selected={recents === 'meals'} onPress={() => setRecents('meals')} />
            </View>
            {recents === 'meals' ? (
              <View style={styles.chips}>
                {MEAL_FILTERS.map((filter) => (
                  <Chip
                    key={filter}
                    label={capitalize(filter)}
                    selected={mealFilter === filter}
                    onPress={() => setMealFilter(filter)}
                  />
                ))}
              </View>
            ) : null}
          </View>
        </>
      ) : null}

      {emptyMessage ? <ThemedText themeColor="textSecondary">{emptyMessage}</ThemedText> : null}
      {noMatch ? (
        <View style={styles.options}>
          <View style={styles.option}>
            <Button label="Scan packaging" kind="secondary" onPress={() => router.push('/scan-packaging')} />
          </View>
          <View style={styles.option}>
            <Button label="Photo of meal" kind="secondary" onPress={() => router.push('/capture')} />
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
          contentContainerStyle={styles.content}
          ListHeaderComponent={header}
          renderItem={({ item: row }) => {
            if (row.kind === 'meal') return <MealRow meal={row.meal} onPress={() => relog(row.meal)} />;
            const { food } = row;
            return (
              <FoodRow
                food={food}
                thumbnailUri={food.label_photo_path ? photos.data?.[food.label_photo_path] : undefined}
                onPress={() =>
                  setSelected({
                    food,
                    initial:
                      row.kind === 'recent' && row.food.last_amount
                        ? { amount: row.food.last_amount, portionLabel: row.food.last_portion_label }
                        : null,
                  })
                }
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
  content: { padding: Spacing.four, paddingBottom: BottomTabInset + Spacing.four + TRAY_BAR_ROOM },
  header: { gap: Spacing.three, marginBottom: Spacing.three },
  input: { padding: Spacing.three, borderRadius: Spacing.three, fontSize: 16 },
  // The option buttons share a row and wrap onto the next line on narrow phones.
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  option: { flexGrow: 1 },
  block: { gap: Spacing.two },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  separator: { height: Spacing.two },
});
