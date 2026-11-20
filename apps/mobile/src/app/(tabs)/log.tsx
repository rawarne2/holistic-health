import type { Food, TrayItem } from '@hh/shared';
import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { FlatList, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/button';
import { FoodRow } from '@/components/food-row';
import { PortionSheet } from '@/components/portion-sheet';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { BottomTabInset, Spacing } from '@/constants/theme';
import { useTray } from '@/ctx/tray';
import { useTheme } from '@/hooks/use-theme';
import { labelPhotoUrls, myFoods, searchFoods } from '@/lib/foods';
import { useDebounced } from '@/lib/use-debounced';

const MIN_QUERY_LENGTH = 2;

export default function LogScreen() {
  const theme = useTheme();
  const { dispatch } = useTray();
  const [text, setText] = useState('');
  const [selected, setSelected] = useState<Food | null>(null);
  const [justLogged, setJustLogged] = useState<string | null>(null);

  const query = useDebounced(text.trim(), 250);
  const searching = query.length >= MIN_QUERY_LENGTH;

  const results = useQuery({
    queryKey: ['foods', 'search', query],
    queryFn: () => searchFoods(query),
    enabled: searching,
  });
  const mine = useQuery({ queryKey: ['foods', 'mine'], queryFn: myFoods });

  const active = searching ? results : mine;
  const foods = active.data ?? [];

  // Short-lived links to the label photos of the foods on screen; links last an hour.
  const photoPaths = foods.flatMap((food) => (food.label_photo_path ? [food.label_photo_path] : [])).sort();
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
    setJustLogged(item.name);
  }

  let emptyMessage: string | null = null;
  if (active.isError) {
    emptyMessage = active.error.message;
  } else if (active.isPending && (searching || mine.fetchStatus !== 'idle')) {
    emptyMessage = 'Searching…';
  } else if (foods.length === 0) {
    emptyMessage = searching ? `No match for "${query}".` : 'Search for a food, or create your own.';
  }

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
        <FlatList
          data={foods}
          keyExtractor={(food) => food.id}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.content}
          ListHeaderComponent={
            <View style={styles.header}>
              <ThemedText type="subtitle">Log</ThemedText>
              <TextInput
                style={[styles.input, { color: theme.text, backgroundColor: theme.backgroundElement }]}
                value={text}
                onChangeText={(next) => {
                  setText(next);
                  setJustLogged(null);
                }}
                placeholder="Search foods"
                placeholderTextColor={theme.textSecondary}
                autoCorrect={false}
                clearButtonMode="while-editing"
                returnKeyType="search"
                accessibilityLabel="Search foods"
              />
              {justLogged ? <ThemedText themeColor="textSecondary">Added {justLogged} to the meal.</ThemedText> : null}
              {!searching && foods.length > 0 ? <ThemedText type="smallBold">My foods</ThemedText> : null}
              {emptyMessage ? <ThemedText themeColor="textSecondary">{emptyMessage}</ThemedText> : null}
            </View>
          }
          renderItem={({ item }) => (
            <FoodRow
              food={item}
              thumbnailUri={item.label_photo_path ? photos.data?.[item.label_photo_path] : undefined}
              onPress={() => setSelected(item)}
            />
          )}
          ItemSeparatorComponent={() => <View style={styles.separator} />}
          ListFooterComponent={
            <View style={styles.footer}>
              <Button label="Scan a nutrition label" kind="secondary" onPress={() => router.push('/label-scan')} />
              <Button label="Create a food" kind="secondary" onPress={() => router.push('/food-new')} />
              <Button label="Describe or photograph instead" kind="secondary" onPress={() => router.push('/capture')} />
            </View>
          }
        />
      </SafeAreaView>
      <PortionSheet food={selected} onClose={() => setSelected(null)} onDone={onDone} />
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  safeArea: { flex: 1 },
  content: { padding: Spacing.four, paddingBottom: BottomTabInset + Spacing.four },
  header: { gap: Spacing.three, marginBottom: Spacing.three },
  input: { padding: Spacing.three, borderRadius: Spacing.three, fontSize: 16 },
  separator: { height: Spacing.two },
  footer: { gap: Spacing.two, marginTop: Spacing.four },
});
