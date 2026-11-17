import { defaultPortion, mealTypeForHour, nutrientsFor, type Food, type MealType, type Portion } from '@hh/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/button';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { foodPortions } from '@/lib/foods';
import { logMeal } from '@/lib/meals';

const MEAL_TYPES: MealType[] = ['breakfast', 'lunch', 'dinner', 'snack'];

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

type Props = { food: Food | null; onClose: () => void; onLogged: (food: Food) => void };

/** Pick how much of a food you had and which meal it was, then log it. */
export function PortionSheet({ food, onClose, onLogged }: Props) {
  return (
    <Modal visible={food !== null} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      {food ? <PortionForm key={food.id} food={food} onClose={onClose} onLogged={onLogged} /> : null}
    </Modal>
  );
}

function PortionForm({ food, onClose, onLogged }: { food: Food; onClose: () => void; onLogged: (food: Food) => void }) {
  const theme = useTheme();
  const queryClient = useQueryClient();
  const portions = useQuery({ queryKey: ['foods', 'portions', food.id], queryFn: () => foodPortions(food.id) });

  const [portion, setPortion] = useState<Portion | null>(() => defaultPortion(food, []));
  const [quantityText, setQuantityText] = useState('1');
  const [amountText, setAmountText] = useState(() => trimNumber(defaultPortion(food, []).amount));
  const [mealType, setMealType] = useState<MealType>(() => mealTypeForHour(new Date().getHours()));

  // Once the food's named portions arrive, start from the first one ("1 large" beats "100 g").
  useEffect(() => {
    if (portions.data && portions.data.length > 0) {
      const first = defaultPortion(food, portions.data);
      setPortion(first);
      setQuantityText('1');
      setAmountText(trimNumber(first.amount));
    }
  }, [portions.data, food]);

  const choices = portionChoices(food, portions.data ?? []);
  const quantity = Number.parseFloat(quantityText);
  const amount = Number.parseFloat(amountText);
  const valid = Number.isFinite(amount) && amount > 0;
  const nutrients = nutrientsFor(food, valid ? amount : 0);

  function choosePortion(next: Portion) {
    setPortion(next);
    setAmountText(trimNumber(next.amount * (Number.isFinite(quantity) && quantity > 0 ? quantity : 1)));
  }

  function changeQuantity(text: string) {
    setQuantityText(text);
    const next = Number.parseFloat(text);
    if (portion && Number.isFinite(next) && next > 0) {
      setAmountText(trimNumber(portion.amount * next));
    }
  }

  function changeAmount(text: string) {
    setAmountText(text);
    setPortion(null); // an exact amount typed by hand is no longer a named portion
  }

  const log = useMutation({
    mutationFn: () =>
      logMeal({
        mealType,
        items: [
          {
            food,
            amount,
            portionLabel: portion ? `${quantityText.trim() || '1'} x ${portion.label}` : `${trimNumber(amount)} ${food.basis_unit}`,
          },
        ],
      }),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['foods'] }),
        queryClient.invalidateQueries({ queryKey: ['meals'] }),
      ]);
      onLogged(food);
    },
  });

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
            </View>
          </View>

          <View style={styles.block}>
            <ThemedText type="smallBold">Meal</ThemedText>
            <View style={styles.chips}>
              {MEAL_TYPES.map((type) => (
                <Chip key={type} label={type} selected={mealType === type} onPress={() => setMealType(type)} />
              ))}
            </View>
          </View>

          <ThemedView type="backgroundElement" style={styles.summary}>
            <ThemedText type="smallBold">{Math.round(nutrients.kcal)} kcal</ThemedText>
            <ThemedText themeColor="textSecondary">
              {nutrients.protein_g} g protein · {nutrients.carbs_g} g carbs · {nutrients.fat_g} g fat
            </ThemedText>
          </ThemedView>

          {log.isError ? <ThemedText style={styles.error}>{log.error.message}</ThemedText> : null}

          <Button label={log.isPending ? 'Logging…' : 'Log'} disabled={!valid || log.isPending} onPress={() => log.mutate()} />
        </ScrollView>
      </SafeAreaView>
    </ThemedView>
  );
}

function Chip({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ selected }} onPress={onPress}>
      <ThemedView type={selected ? 'backgroundSelected' : 'backgroundElement'} style={styles.chip}>
        <ThemedText type={selected ? 'smallBold' : 'small'}>{label}</ThemedText>
      </ThemedView>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  safeArea: { flex: 1 },
  content: { padding: Spacing.four, gap: Spacing.four },
  block: { gap: Spacing.two },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  chip: { paddingVertical: Spacing.two, paddingHorizontal: Spacing.three, borderRadius: Spacing.four },
  fields: { flexDirection: 'row', gap: Spacing.three },
  field: { flex: 1, gap: Spacing.one },
  input: { padding: Spacing.three, borderRadius: Spacing.three, fontSize: 16 },
  summary: { padding: Spacing.three, borderRadius: Spacing.three, gap: Spacing.one },
  error: { color: '#D92D20' },
});
