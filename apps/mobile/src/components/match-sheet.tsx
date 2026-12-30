import type { Food, MatchCandidate, TrayItem } from '@hh/shared';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { Modal, ScrollView, StyleSheet, TextInput } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { FoodRow } from '@/components/food-row';
import { SheetHeader } from '@/components/sheet-header';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { foodPortions, searchFoods } from '@/lib/foods';
import { useDebounced } from '@/lib/use-debounced';

type Props = {
  item: TrayItem | null;
  onClose: () => void;
  onPick: (food: MatchCandidate) => void;
};

/** Change match: the item's best database foods first, then a search of every food. */
export function MatchSheet({ item, onClose, onPick }: Props) {
  return (
    <Modal visible={item !== null} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      {item ? <MatchSheetBody key={item.key} item={item} onClose={onClose} onPick={onPick} /> : null}
    </Modal>
  );
}

function MatchSheetBody({ item, onClose, onPick }: { item: TrayItem } & Omit<Props, 'item'>) {
  const theme = useTheme();
  const [query, setQuery] = useState('');
  const [picking, setPicking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const term = useDebounced(query.trim(), 250);
  const results = useQuery({
    queryKey: ['match-search', term],
    queryFn: () => searchFoods(term),
    enabled: term.length >= 2,
  });
  const candidates = item.capture?.candidates ?? [];
  // Set once the sheet is closed or a food is picked: a search pick still loading its portions
  // then does nothing, so it can't change the item after you closed the sheet or picked another food.
  const finished = useRef(false);
  useEffect(() => {
    // Reset on mount too: Strict Mode runs this cleanup once before the sheet is really closed.
    finished.current = false;
    return () => {
      finished.current = true;
    };
  }, []);

  function pick(food: MatchCandidate) {
    if (finished.current) return;
    finished.current = true;
    onPick(food);
  }

  function close() {
    finished.current = true;
    onClose();
  }

  // A food from search has no score or portions yet; fetch its portions so it is portioned like a candidate.
  async function pickFood(food: Food) {
    if (picking || finished.current) return;
    setPicking(true);
    setError(null);
    try {
      const portions = await foodPortions(food.id);
      pick({ ...food, score: 0, portions });
    } catch {
      if (!finished.current) setError('Could not load that food. Try again.');
    } finally {
      if (!finished.current) setPicking(false);
    }
  }

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea} edges={['left', 'right']}>
        <SheetHeader onClose={close} />
        <ScrollView contentInsetAdjustmentBehavior="automatic" automaticallyAdjustKeyboardInsets contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <ThemedText type="subtitle">Match “{item.name}”</ThemedText>
          {candidates.length > 0 ? <ThemedText type="smallBold">Best matches</ThemedText> : null}
          {candidates.map((food) => (
            <FoodRow key={food.id} food={food} onPress={() => pick(food)} />
          ))}
          <ThemedText type="smallBold">Search all foods</ThemedText>
          <TextInput
            style={[styles.input, { color: theme.text, backgroundColor: theme.backgroundElement }]}
            value={query}
            onChangeText={setQuery}
            placeholder="Search foods"
            placeholderTextColor={theme.textSecondary}
            accessibilityLabel="Search foods"
            autoCapitalize="none"
            autoCorrect={false}
          />
          {error ? <ThemedText themeColor="danger">{error}</ThemedText> : null}
          {(results.data ?? []).map((food) => (
            <FoodRow key={food.id} food={food} onPress={() => void pickFood(food)} />
          ))}
          {term.length >= 2 && results.data?.length === 0 ? (
            <ThemedText themeColor="textSecondary">No foods match “{term}”.</ThemedText>
          ) : null}
        </ScrollView>
      </SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  safeArea: { flex: 1 },
  content: { padding: Spacing.four, paddingTop: Spacing.two, gap: Spacing.three },
  input: { padding: Spacing.three, borderRadius: Spacing.three, fontSize: 16 },
});
