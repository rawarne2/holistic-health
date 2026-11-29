import {
  cookedEntryLabel,
  cookedFromDry,
  cupPortion,
  defaultPortion,
  dryFromCooked,
  modeNames,
  nutrientsFor,
  parseCookedCups,
  parsePortionLabel,
  rememberEditedPortion,
  resolveCookedKind,
  trayItemFromFood,
  type EnteredAs,
  type Food,
  type Portion,
  type TrayItem,
} from '@hh/shared';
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
    // The kind was settled when the item was added; 'none' stops it being guessed again.
    cooked_kind: item.cookedKind ?? 'none',
    is_mine: false,
    times_logged: 0,
    last_logged_at: null,
  };
}

/**
 * The sheet's result, keeping the original's origin: where its numbers came from, its capture, and its generic tag.
 * When you changed a captured item's portion, a later answer or re-match keeps the weight you set.
 */
export function keepOrigin(edited: TrayItem, original: TrayItem): TrayItem {
  const kept: TrayItem = {
    ...edited,
    foodId: original.foodId,
    numbersFrom: original.numbersFrom,
    ...(original.capture ? { capture: original.capture } : {}),
    ...(original.isGeneric ? { isGeneric: true } : {}),
  };
  const portionChanged =
    edited.amount !== original.amount ||
    edited.portionLabel !== original.portionLabel ||
    (edited.enteredAs ?? 'as_sold') !== (original.enteredAs ?? 'as_sold');
  return portionChanged ? rememberEditedPortion(kept) : kept;
}

type Initial = { amount: number; portionLabel: string | null; key?: string; enteredAs?: EnteredAs };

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

  const kind = resolveCookedKind(food.cooked_kind, food.name, food.kcal_per_100);
  // New items open cooked (how people measure); reopened ones in the mode they were entered in.
  const [mode, setMode] = useState<EnteredAs>(() => (kind ? (initial ? (initial.enteredAs ?? 'as_sold') : 'cooked') : 'as_sold'));
  const cooking = mode === 'cooked' && kind !== null;
  const firstPortion = (): Portion => (cooking && kind ? cupPortion(kind) : defaultPortion(food, []));

  const [portion, setPortion] = useState<Portion | null>(() => (initial ? null : firstPortion()));
  const [quantityText, setQuantityText] = useState('1');
  // Set once you pick a portion, switch mode, or edit a number; until then an `initial` amount and label are kept exactly.
  const [touched, setTouched] = useState(false);
  // What the amount field shows: cooked weight in Cooked mode, the label's own weight otherwise.
  const [amountText, setAmountText] = useState(() =>
    trimNumber(initial ? (cooking && kind ? cookedFromDry(kind, initial.amount) : initial.amount) : firstPortion().amount),
  );

  useEffect(() => {
    // Never overwrite something you already changed (`initial` is a new object every render).
    if (touched) return;
    if (initial) {
      if (cooking && kind) {
        // "2 cups cooked (…)": preselect the cup so "How many" can be edited.
        const cups = initial.portionLabel ? parseCookedCups(initial.portionLabel) : null;
        if (cups !== null) {
          setPortion(cupPortion(kind));
          setQuantityText(String(cups));
        }
        return;
      }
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
    if (cooking) return; // the cup is already chosen
    // Once the food's named portions arrive, start from the first one ("1 large" beats "100 g").
    if (portions.data && portions.data.length > 0) {
      const first = defaultPortion(food, portions.data);
      setPortion(first);
      setQuantityText('1');
      setAmountText(trimNumber(first.amount));
    }
  }, [portions.data, food, initial, touched, cooking, kind]);

  const choices = cooking && kind ? [cupPortion(kind)] : portionChoices(food, portions.data ?? []);
  const quantity = Number.parseFloat(quantityText);
  const untouched = initial !== null && !touched;
  const shown = Number.parseFloat(amountText);
  // The amount logged is always in the label's own (as sold) unit.
  const amount = untouched ? initial.amount : cooking && kind ? dryFromCooked(kind, shown) : shown;
  const valid = Number.isFinite(amount) && amount > 0;
  const nutrients = nutrientsFor(food, valid ? amount : 0);
  const names = kind ? modeNames(kind) : null;

  function switchMode(next: EnteredAs) {
    if (next === mode) return;
    setTouched(true);
    setMode(next);
    const first = next === 'cooked' && kind ? cupPortion(kind) : defaultPortion(food, portions.data ?? []);
    setPortion(first);
    setQuantityText('1');
    setAmountText(trimNumber(first.amount));
  }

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
    const key = initial?.key ?? newTrayKey();
    if (untouched && initial.portionLabel) {
      onDone(trayItemFromFood(food, initial.amount, initial.portionLabel, key, mode));
      return;
    }
    if (cooking && kind) {
      const entry = portion && Number.isFinite(quantity) && quantity > 0 ? { cups: quantity } : { cookedAmount: shown };
      onDone(trayItemFromFood(food, amount, cookedEntryLabel(kind, entry, amount, food.basis_unit), key, 'cooked'));
      return;
    }
    const label = portion ? `${quantityText.trim() || '1'} x ${portion.label}` : `${trimNumber(amount)} ${food.basis_unit}`;
    onDone(trayItemFromFood(food, amount, label, key, 'as_sold'));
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

          {names ? (
            <View style={styles.chips} accessibilityRole="tablist">
              <Chip role="tab" label={names.cooked} selected={cooking} onPress={() => switchMode('cooked')} />
              <Chip role="tab" label={names.asSold} selected={!cooking} onPress={() => switchMode('as_sold')} />
            </View>
          ) : null}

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
                {cooking && names ? `${names.cooked} weight (${food.basis_unit})` : `Amount (${food.basis_unit})`}
              </ThemedText>
              <TextInput
                style={inputStyle}
                value={amountText}
                onChangeText={changeAmount}
                keyboardType="decimal-pad"
                accessibilityLabel={cooking && names ? `${names.cooked} weight in ${food.basis_unit}` : `Amount in ${food.basis_unit}`}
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
            {cooking && names && valid ? (
              <ThemedText type="small" themeColor="textSecondary">
                Counted as {Math.round(amount)} {food.basis_unit} {names.asSold.toLowerCase()} from the label
              </ThemedText>
            ) : null}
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
