import type { Food } from '@hh/shared';
import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { FlatList, Keyboard, Modal, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/button';
import { FoodEditor } from '@/components/food-editor';
import { FoodRow } from '@/components/food-row';
import { groupedRow } from '@/components/grouped-row';
import { SearchField } from '@/components/search-field';
import { SheetHeader } from '@/components/sheet-header';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { myFoodsQuery } from '@/lib/my-foods';
import { matchByName } from '@/lib/recents';

/** A list shorter than this is read faster than searched. */
const SEARCH_FROM = 10;

/** The foods you created or scanned from a label, to change or delete them. */
export default function MyFoodsScreen() {
  const foods = useQuery(myFoodsQuery);
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState<Food | null>(null);
  const all = foods.data ?? [];
  const searchable = all.length >= SEARCH_FROM;
  const shown =
    searchable && query.trim()
      ? matchByName(all.map((food) => ({ name: [food.name, food.detail, food.brand].join(' '), food })), query).map(({ food }) => food)
      : all;
  const close = () => setEditing(null);

  const header = (
    <View style={styles.header}>
      <ThemedText type="subtitle">Your foods</ThemedText>
      {all.length > 0 ? (
        <ThemedText themeColor="textSecondary">Foods you created or scanned from a label. Tap one to change or delete it.</ThemedText>
      ) : null}
      {searchable ? <SearchField label="Search your foods" value={query} onChangeText={setQuery} /> : null}
      {foods.isPending ? <ThemedText themeColor="textSecondary">Loading…</ThemedText> : null}
      {foods.data?.length === 0 ? (
        <ThemedText themeColor="textSecondary">Foods you create or scan from a label show up here.</ThemedText>
      ) : null}
      {all.length > 0 && shown.length === 0 ? <ThemedText themeColor="textSecondary">{`No match for "${query.trim()}".`}</ThemedText> : null}
      {foods.error ? (
        <>
          <ThemedText themeColor="danger">{foods.error.message}</ThemedText>
          <Button label="Try again" kind="secondary" onPress={() => void foods.refetch()} />
        </>
      ) : null}
    </View>
  );

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.container} edges={['left', 'right']}>
        <SheetHeader onClose={() => router.back()} />
        <FlatList
          data={shown}
          keyExtractor={(food) => food.id}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          contentInsetAdjustmentBehavior="automatic"
          contentContainerStyle={styles.content}
          ListHeaderComponent={header}
          renderItem={({ item, index }) => (
            <FoodRow
              food={item}
              // All of them are yours.
              tag=""
              hint="Change or delete it"
              shape={groupedRow(index, shown.length)}
              onPress={() => {
                Keyboard.dismiss();
                setEditing(item);
              }}
            />
          )}
          ItemSeparatorComponent={RowSeparator}
        />
      </SafeAreaView>
      <Modal visible={editing !== null} animationType="slide" presentationStyle="pageSheet" onRequestClose={close}>
        {editing ? <FoodEditor key={editing.id} food={editing} onClose={close} onSaved={close} onDeleted={close} /> : null}
      </Modal>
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
  content: { padding: Spacing.four, paddingTop: Spacing.two },
  header: { gap: Spacing.three, marginBottom: Spacing.three },
  separator: { height: StyleSheet.hairlineWidth, marginLeft: Spacing.three },
});
