import { defaultPortion, nutrientsFor, parsePortionLabel, trayItemFromFood, type Food, type Portion, type TrayItem } from '@hh/shared';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/button';
import { Chip } from '@/components/chip';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { newTrayKey } from '@/ctx/tray';
import { useTheme } from '@/hooks/use-theme';
import { foodPortions } from '@/lib/foods';

const trimNumber = (value: number) => String(Math.round(value * 10) / 10);

/** Every way to measure this food: its named portions, its serving, and 100 of its unit. */
function portionChoices(food: Food, portions: Portion[]): Portion[] {
  const choices = [...portions];
  if (food.serving_label && food.serving_amount) {
    choices.push({ label: food.serving_label, amount: food.serving_amount });
  }
  choices.push({ label: `100 ${food.basis_unit}`, amount: 100 });
  const seen = new Set<string>();
  return choices.filter((choice) => {
    const key = choice.label.toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** A tray item as a food the portion sheet can edit. */
export function trayItemAsFood(item: TrayItem): Food {
  return {
    id: item.foodId ?? item.key,
    name: item.name,
    detail: item.detail,
    brand: item.brand,
    source: item.numbersFrom === 'database' ? 'usda_sr_legacy' : 'manual',
    basis_unit: item.basisUnit,
    ...item.per100,
    // No serving chip: the sheet already starts on the item's current label and amount.
    serving_label: null,
    serving_amount: null,
    label_photo_path: null,
    is_mine: false,
    times_logged: 0,
    last_logged_at: null,
  };
}

/** The sheet's result, keeping where the original's numbers came from (the sheet only changes amount and label). */
export function keepOrigin(edited: TrayItem, original: TrayItem): TrayItem {
  return { ...edited, foodId: original.foodId, numbersFrom: original.numbersFrom };
}

type Initial = { amount: number; portionLabel: string | null; key?: string };

type Props = {
  food: Food | null;
  /** Start from this amount and label instead of the food's default (Recents, or editing a tray item). */
  initial?: Initial | null;
  /** Fetch the food's named portions. Off when the food has no database id (a tray item without one). */
  fetchPortions?: boolean;
  onClose: () => void;
  onDone: (item: TrayItem) => void;
};

/** Pick how much of a food you had, then add it to the tray (or update it there). */
export function PortionSheet({ food, initial = null, fetchPortions = true, onClose, onDone }: Props) {
  return (
    <Modal visible={food !== null} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      {food ? (
        <PortionForm
          key={initial?.key ?? food.id}
          food={food}
          initial={initial}
          fetchPortions={fetchPortions}
          onClose={onClose}
          onDone={onDone}
        />
      ) : null}
    </Modal>
  );
}

function PortionForm({
  food,
  initial,
  fetchPortions,
  onClose,
  onDone,
}: {
  food: Food;
  initial: Initial | null;
  fetchPortions: boolean;
  onClose: () => void;
  onDone: (item: TrayItem) => void;
}) {
  const theme = useTheme();
  const portions = useQuery({
    queryKey: ['foods', 'portions', food.id],
    queryFn: () => foodPortions(food.id),
    enabled: fetchPortions,
  });

  const [portion, setPortion] = useState<Portion | null>(() => (initial ? null : defaultPortion(food, [])));
  const [quantityText, setQuantityText] = useState('1');
  // Set once you pick a portion or edit a number; until then an `initial` amount and label are kept exactly.
  const [touched, setTouched] = useState(false);
  const [amountText, setAmountText] = useState(() => trimNumber(initial ? initial.amount : defaultPortion(food, []).amount));

  // Once the food's named portions arrive, start from the first one ("1 large" beats "100 g"),
  // unless we were given an amount to start from (then select its portion, if it names one).
  useEffect(() => {
    // Never overwrite something you already changed (`initial` is a new object every render).
    if (touched) return;
    if (initial) {
      // Preselect the portion the starting label names ("2 x 1 large"), so "How many" can be edited.
      // The amount stays as it was: `untouched` below keeps it until something changes.
      const parsed = initial.portionLabel ? parsePortionLabel(initial.portionLabel) : null;
      const match =
        parsed && portionChoices(food, portions.data ?? []).find((c) => c.label.toLowerCase() === parsed.portion.toLowerCase());
      if (parsed && match) {
        setPortion(match);
        setQuantityText(String(parsed.quantity));
      }
      return;
    }
    if (portions.data && portions.data.length > 0) {
      const first = defaultPortion(food, portions.data);
      setPortion(first);
      setQuantityText('1');
      setAmountText(trimNumber(first.amount));
    }
  }, [portions.data, food, initial, touched]);

  const choices = portionChoices(food, portions.data ?? []);
  const quantity = Number.parseFloat(quantityText);
  const untouched = initial !== null && !touched;
  const amount = untouched ? initial.amount : Number.parseFloat(amountText);
  const valid = Number.isFinite(amount) && amount > 0;
  const nutrients = nutrientsFor(food, valid ? amount : 0);

  function choosePortion(next: Portion) {
    setTouched(true);
    setPortion(next);
    setAmountText(trimNumber(next.amount * (Number.isFinite(quantity) && quantity > 0 ? quantity : 1)));
  }

  function changeQuantity(text: string) {
    setTouched(true);
    setQuantityText(text);
    const next = Number.parseFloat(text);
    if (portion && Number.isFinite(next) && next > 0) {
      setAmountText(trimNumber(portion.amount * next));
    }
  }

  function changeAmount(text: string) {
    setTouched(true);
    setAmountText(text);
    setPortion(null); // an exact amount typed by hand is no longer a named portion
  }

  function done() {
    const label =
      untouched && initial.portionLabel
        ? initial.portionLabel
        : portion
          ? `${quantityText.trim() || '1'} x ${portion.label}`
          : `${trimNumber(amount)} ${food.basis_unit}`;
    onDone(trayItemFromFood(food, amount, label, initial?.key ?? newTrayKey()));
  }

  const inputStyle = [styles.input, { color: theme.text, backgroundColor: theme.backgroundElement }];

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <Pressable accessibilityRole="button" onPress={onClose}>
            <ThemedText type="linkPrimary">Cancel</ThemedText>
          </Pressable>

          <View style={styles.block}>
            <ThemedText type="subtitle">{food.name}</ThemedText>
            {food.detail || food.brand ? (
              <ThemedText themeColor="textSecondary">{[food.detail, food.brand].filter(Boolean).join(' · ')}</ThemedText>
            ) : null}
          </View>

          <View style={styles.block}>
            <ThemedText type="smallBold">Portion</ThemedText>
            <View style={styles.chips}>
              {choices.map((choice) => (
                <Chip
                  key={choice.label}
                  label={choice.label}
                  selected={portion?.label === choice.label}
                  onPress={() => choosePortion(choice)}
                />
              ))}
            </View>
          </View>

          <View style={styles.fields}>
            <View style={styles.field}>
              <ThemedText type="small" themeColor="textSecondary">
                How many
              </ThemedText>
              <TextInput
                style={inputStyle}
                value={quantityText}
                onChangeText={changeQuantity}
                keyboardType="decimal-pad"
                editable={portion !== null}
                accessibilityLabel="How many portions"
              />
            </View>
            <View style={styles.field}>
              <ThemedText type="small" themeColor="textSecondary">
                Amount ({food.basis_unit})
              </ThemedText>
              <TextInput
                style={inputStyle}
                value={amountText}
                onChangeText={changeAmount}
                keyboardType="decimal-pad"
                accessibilityLabel={`Amount in ${food.basis_unit}`}
              />
              {initial?.portionLabel && !initial.key ? (
                <ThemedText type="small" themeColor="textSecondary">
                  Last time: {initial.portionLabel}
                </ThemedText>
              ) : null}
            </View>
          </View>

          <ThemedView type="backgroundElement" style={styles.summary}>
            <ThemedText type="smallBold">{Math.round(nutrients.kcal)} kcal</ThemedText>
            <ThemedText themeColor="textSecondary">
              {nutrients.protein_g} g protein · {nutrients.carbs_g} g carbs · {nutrients.fat_g} g fat
            </ThemedText>
          </ThemedView>

          <Button label={initial?.key ? 'Update' : 'Add'} disabled={!valid} onPress={done} />
        </ScrollView>
      </SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  safeArea: { flex: 1 },
  content: { padding: Spacing.four, gap: Spacing.four },
  block: { gap: Spacing.two },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  fields: { flexDirection: 'row', gap: Spacing.three },
  field: { flex: 1, gap: Spacing.one },
  input: { padding: Spacing.three, borderRadius: Spacing.three, fontSize: 16 },
  summary: { padding: Spacing.three, borderRadius: Spacing.three, gap: Spacing.one },
});
