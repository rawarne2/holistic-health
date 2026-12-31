import { trayItemFromLogged, type EnteredAs, type Food, type LoggedItem, type TrayItem } from '@hh/shared';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { AccessibilityInfo, Alert, FlatList, Keyboard, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ActionTile } from '@/components/action-tile';
import { Chip } from '@/components/chip';
import { EarlierCard } from '@/components/earlier-card';
import { FavoriteButton } from '@/components/favorites/favorite-button';
import { FavoriteMealRow } from '@/components/favorites/favorite-meal-row';
import { FoodRow } from '@/components/food-row';
import { groupedRow } from '@/components/grouped-row';
import { IconButton } from '@/components/icon-button';
import { MealRow } from '@/components/meal-row';
import { keepOrigin, PortionSheet, trayItemAsFood } from '@/components/portion-sheet';
import { SearchField } from '@/components/search-field';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { TRAY_BAR_HEIGHT, TrayBar, useTrayBarBottom } from '@/components/tray-bar';
import { WorkoutBar } from '@/components/workout/workout-bar';
import { Spacing } from '@/constants/theme';
import { newTrayKey, useTray } from '@/ctx/tray';
import { useAskAgain } from '@/hooks/use-ask-again';
import { useBarGrowth, useWorkoutBarSpace } from '@/hooks/use-bar-space';
import { useFavorites } from '@/hooks/use-favorites';
import { useTheme } from '@/hooks/use-theme';
import type { FavoriteMeal } from '@/lib/favorites';
import { favoriteRows } from '@/lib/favorites-logic';
import { labelPhotoUrls, recentFoods, searchFoods, type RecentFood } from '@/lib/foods';
import { recentMeals, recentUnmatchedItems, type Meal, type UnmatchedItem } from '@/lib/meals';
import { estimateKey, matchByName, mixRecents, pastMeals } from '@/lib/recents';
import { useDebounced } from '@/lib/use-debounced';

const MIN_QUERY_LENGTH = 2;
const RECENTS_TABS = [
  { value: 'all', label: 'All' },
  { value: 'items', label: 'Items' },
  { value: 'meals', label: 'Meals' },
  { value: 'favorites', label: 'Favorites' },
] as const;
type RecentsTab = (typeof RECENTS_TABS)[number]['value'];

type Initial = { amount: number; portionLabel: string | null; enteredAs?: EnteredAs };
/** `origin` is set for an item logged without a database food: its result keeps that origin. */
type Selected = { food: Food; initial: Initial | null; origin?: TrayItem };
type Row =
  | { kind: 'search'; food: Food }
  | { kind: 'recent'; food: RecentFood }
  | { kind: 'meal'; meal: Meal }
  | { kind: 'favorite-meal'; meal: FavoriteMeal }
  | { kind: 'estimate'; item: UnmatchedItem; asTray: TrayItem };

/** An estimated item's row: its tray item (for the numbers and the sheet) and its last amount as the serving. */
function estimateRow(item: UnmatchedItem): Row {
  return { kind: 'estimate', item, asTray: trayItemFromLogged(item, estimateKey(item.name)) };
}

/** What the portion sheet edits for an estimated item, keeping its origin (no database food). */
function selectEstimate(asTray: TrayItem): Selected {
  const origin = { ...asTray, key: newTrayKey() };
  return { food: trayItemAsFood(origin), initial: { amount: origin.amount, portionLabel: origin.portionLabel, enteredAs: origin.enteredAs }, origin };
}

/** The sheet's result, with the original's origin kept when it had one. */
function fromSheet(item: TrayItem, selected: Selected | null): TrayItem {
  return selected?.origin ? keepOrigin(item, selected.origin) : item;
}

export default function FoodScreen() {
  const { tray, dispatch } = useTray();
  const trayBarBottom = useTrayBarBottom();
  const workoutBarSpace = useWorkoutBarSpace();
  const trayBarHeight = TRAY_BAR_HEIGHT + useBarGrowth();
  const [text, setText] = useState('');
  const [selected, setSelected] = useState<Selected | null>(null);
  const [justAdded, setJustAdded] = useState<string | null>(null);
  const [chosen, setRecents] = useState<RecentsTab>('all');
  // Without favorites (not read yet, or they cannot be) their tab is not there.
  const favorites = useFavorites();
  const recents = chosen === 'favorites' && !favorites.favorites ? 'all' : chosen;

  // "Added …." goes stale once the tray is logged or cleared, or you leave this screen.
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
  useFocusEffect(useAskAgain());

  /** Opens another screen, first dropping the keyboard and the search box's focus. */
  function go(href: Parameters<typeof router.push>[0]) {
    Keyboard.dismiss();
    router.push(href);
  }

  /** Opens the capture screen to type or dictate what you ate. */
  const describe = () => go({ pathname: '/capture', params: { mode: 'text' } });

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
  // Searching needs these too: what you ate without a database food is matched by name and listed first.
  const estimates = useQuery({
    queryKey: ['meals', 'unmatched'],
    queryFn: () => recentUnmatchedItems(),
    enabled: searching || recents !== 'meals',
  });
  const multiItemMeals = pastMeals(meals.data ?? []);

  // One list, whatever it shows, so the search box in its header keeps focus when the mode changes.
  let rows: Row[];
  let shown: (typeof results | typeof foods | typeof meals | typeof estimates)[];
  if (searching) {
    shown = [results, estimates];
    // Wait for both, so what you ate doesn't pop in above database results already on screen.
    rows = estimates.isPending
      ? []
      : [
          ...matchByName(estimates.data ?? [], query).map(estimateRow),
          ...(results.data ?? []).map((food): Row => ({ kind: 'search', food })),
        ];
  } else if (recents === 'items') {
    shown = [foods, estimates];
    rows =
      foods.isPending || estimates.isPending
        ? []
        : mixRecents(foods.data ?? [], [], estimates.data ?? []).map((entry) =>
            entry.kind === 'food' ? { kind: 'recent', food: entry.food } : estimateRow(entry.item),
          );
  } else if (recents === 'meals') {
    shown = [meals];
    rows = multiItemMeals.map((meal) => ({ kind: 'meal', meal }));
  } else if (recents === 'favorites' && favorites.favorites) {
    shown = [];
    rows = favoriteRows(favorites.favorites).map((entry) =>
      entry.kind === 'food' ? { kind: 'recent', food: entry.food } : { kind: 'favorite-meal', meal: entry.meal },
    );
  } else {
    shown = [foods, meals, estimates];
    // Wait for all, so meals and estimates don't pop in and reshuffle the foods already on screen.
    rows =
      foods.isPending || meals.isPending || estimates.isPending
        ? []
        : mixRecents(foods.data ?? [], multiItemMeals, estimates.data ?? []).map((entry) =>
            entry.kind === 'food'
              ? { kind: 'recent', food: entry.food }
              : entry.kind === 'meal'
                ? entry
                : estimateRow(entry.item),
          );
  }
  const failed = shown.find((query) => query.isError)?.error ?? null;
  const pending = shown.some((query) => query.isPending);

  // Short-lived links to the label photos of the foods on screen; links last an hour.
  const photoPaths = rows
    .flatMap((row) =>
      (row.kind === 'search' || row.kind === 'recent') && row.food.label_photo_path ? [row.food.label_photo_path] : [],
    )
    .sort();
  const photos = useQuery({
    queryKey: ['foods', 'label-urls', photoPaths],
    queryFn: () => labelPhotoUrls(photoPaths),
    enabled: photoPaths.length > 0,
    staleTime: 50 * 60 * 1000,
    placeholderData: keepPreviousData,
  });

  function onDone(done: TrayItem) {
    const item = fromSheet(done, selected);
    dispatch({ type: 'add', items: [item] });
    setSelected(null);
    setText('');
    setJustAdded(item.name);
    AccessibilityInfo.announceForAccessibilityWithOptions(`Added ${item.name}`, { queue: true });
  }

  /** Adds an exact copy of a past or favorite meal's items to the tray, then opens the tray. */
  function relog(meal: { id: string; meal_items: LoggedItem[] }) {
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
    Alert.alert("You're editing an entry", 'Add these items to it, or drop your unsaved changes and log them separately.', [
      { text: 'Add to it', onPress: addAndOpen },
      {
        text: 'Start new',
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
    else if (recents === 'favorites') emptyMessage = 'No favorites yet. Tap the heart on a meal, or open a food and tap it there.';
    else if (recents === 'meals') emptyMessage = 'Meals of two or more items you log show up here.';
    else emptyMessage = 'Foods and meals you log show up here.';
  }

  const header = (
    <View style={styles.header}>
      <View style={styles.titleRow}>
        <ThemedText type="subtitle">Food</ThemedText>
        <IconButton
          icon={{ ios: 'calendar', android: 'calendar_month', web: 'calendar_month' }}
          label="History"
          color="accent"
          onPress={() => go('/history')}
        />
      </View>
      <SearchField
        label="Search foods"
        value={text}
        onChangeText={(next) => {
          setText(next);
          setJustAdded(null);
        }}
      />

      {!searching ? (
        <>
          <View style={styles.options}>
            <ActionTile icon="barcode.viewfinder" label="Scan packaging" onPress={() => go('/scan-packaging')} />
            <ActionTile icon="camera" label="Photo of meal" onPress={() => go('/capture')} />
            <ActionTile icon="text.bubble" label="Describe" onPress={describe} />
            <ActionTile icon="square.and.pencil" label="Manual entry" onPress={() => go('/food-new')} />
          </View>

          <View style={styles.block}>
            {/* Beside the heading, so adding something never moves the list under your finger. */}
            <View style={styles.recentsTitle}>
              <ThemedText type="heading">{recents === 'favorites' ? 'Favorites' : 'Recents'}</ThemedText>
              {justAdded ? (
                <ThemedText type="small" themeColor="textSecondary" numberOfLines={1} style={styles.added}>
                  Added {justAdded}
                </ThemedText>
              ) : null}
            </View>
            <View style={styles.chips} accessibilityRole="tablist">
              {RECENTS_TABS.filter(({ value }) => value !== 'favorites' || favorites.favorites).map((tab) => (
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
          <ActionTile icon="barcode.viewfinder" label="Scan packaging" onPress={() => go('/scan-packaging')} />
          <ActionTile icon="camera" label="Photo of meal" onPress={() => go('/capture')} />
          <ActionTile icon="text.bubble" label="Describe" onPress={describe} />
          <ActionTile icon="plus.square" label="Create a food" onPress={() => go('/food-new')} />
        </View>
      ) : null}
    </View>
  );

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
        <FlatList
          data={rows}
          keyExtractor={(row) =>
            row.kind === 'meal' || row.kind === 'favorite-meal'
              ? `${row.kind}:${row.meal.id}`
              : row.kind === 'estimate'
                ? row.asTray.key
                : `${row.kind}:${row.food.id}`
          }
          keyboardShouldPersistTaps="handled"
          // Search results run under the keyboard: a drag puts it away.
          keyboardDismissMode="on-drag"
          // Clear the floating bars: the tray bar's offset from the bottom, the workout bar under it, the tray bar's height, and a gap above it.
          contentContainerStyle={[styles.content, { paddingBottom: trayBarBottom + workoutBarSpace + trayBarHeight + Spacing.four }]}
          ListHeaderComponent={header}
          renderItem={({ item: row, index }) => {
            const shape = groupedRow(index, rows.length);
            if (row.kind === 'meal') {
              const favorite = favorites.meal(row.meal);
              return (
                <MealRow
                  meal={row.meal}
                  shape={shape}
                  onPress={() => relog(row.meal)}
                  action={favorite ? <FavoriteButton favorite={favorite} label={`Favorite this ${row.meal.meal_type}`} /> : undefined}
                />
              );
            }
            if (row.kind === 'favorite-meal') {
              return (
                <FavoriteMealRow
                  meal={row.meal}
                  shape={shape}
                  onPress={() => relog(row.meal)}
                  onRemove={() => favorites.meal(row.meal)?.toggle()}
                />
              );
            }
            if (row.kind === 'estimate') {
              const { asTray } = row;
              return (
                <FoodRow
                  shape={shape}
                  // The row's calories are for the amount last logged.
                  food={{ ...trayItemAsFood(asTray), serving_amount: asTray.amount, serving_label: asTray.portionLabel }}
                  tag={asTray.numbersFrom === 'estimate' ? 'Estimated' : undefined}
                  onPress={() => {
                    Keyboard.dismiss();
                    setSelected(selectEstimate(asTray));
                  }}
                />
              );
            }
            const { food } = row;
            return (
              <FoodRow
                shape={shape}
                food={food}
                // Everything in Recents was logged before, so the tag only helps in search results.
                showLoggedBefore={row.kind === 'search'}
                thumbnailUri={food.label_photo_path ? photos.data?.[food.label_photo_path] : undefined}
                onPress={() => {
                  Keyboard.dismiss();
                  setSelected({
                    food,
                    initial:
                      row.kind === 'recent' && row.food.last_amount
                        ? { amount: row.food.last_amount, portionLabel: row.food.last_portion_label, enteredAs: row.food.last_entered_as ?? undefined }
                        : null,
                  });
                }}
              />
            );
          }}
          ItemSeparatorComponent={RowSeparator}
        />
      </SafeAreaView>
      <TrayBar lift={workoutBarSpace} />
      <EarlierCard lift={workoutBarSpace} />
      <WorkoutBar />
      <PortionSheet
        food={selected?.food ?? null}
        initial={selected?.initial ?? null}
        // An item logged without a database food has no named portions to fetch.
        fetchPortions={!selected?.origin}
        onClose={() => setSelected(null)}
        onDone={onDone}
      />
    </ThemedView>
  );
}

/** A hairline inside the card, from where the rows' text starts. */
function RowSeparator() {
  const theme = useTheme();
  return (
    <ThemedView type="backgroundElement">
      <View style={[styles.separator, { backgroundColor: theme.separator }]} />
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  safeArea: { flex: 1 },
  content: { padding: Spacing.four },
  header: { gap: Spacing.three, marginBottom: Spacing.three },
  titleRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  // Four ways to log, in one row of equal tiles, or two rows at large text.
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  block: { gap: Spacing.two },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  separator: { height: StyleSheet.hairlineWidth, marginLeft: Spacing.three },
  recentsTitle: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: Spacing.three },
  added: { flexShrink: 1 },
});
