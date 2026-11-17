import { caloriesLookOff, per100FromServing, type Food } from '@hh/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/button';
import { PortionSheet } from '@/components/portion-sheet';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { createFood } from '@/lib/foods';

/** Blank counts as zero; anything that is not a number is NaN. */
const toNumber = (text: string) => (text.trim() === '' ? 0 : Number(text.trim()));

export default function NewFoodScreen() {
  const queryClient = useQueryClient();
  const [name, setName] = useState('');
  const [detail, setDetail] = useState('');
  const [brand, setBrand] = useState('');
  const [servingLabel, setServingLabel] = useState('');
  const [servingAmount, setServingAmount] = useState('');
  const [unit, setUnit] = useState<'g' | 'ml'>('g');
  const [kcal, setKcal] = useState('');
  const [protein, setProtein] = useState('');
  const [carbs, setCarbs] = useState('');
  const [fat, setFat] = useState('');
  const [created, setCreated] = useState<Food | null>(null);

  const serving = Number(servingAmount.trim());
  const perServing = { kcal: toNumber(kcal), protein_g: toNumber(protein), carbs_g: toNumber(carbs), fat_g: toNumber(fat) };
  const numbersValid = Object.values(perServing).every((value) => Number.isFinite(value) && value >= 0);
  const valid =
    name.trim().length >= 2 &&
    servingLabel.trim() !== '' &&
    Number.isFinite(serving) &&
    serving > 0 &&
    kcal.trim() !== '' &&
    numbersValid;

  const save = useMutation({
    mutationFn: () =>
      createFood({
        name: name.trim(),
        detail: detail.trim() || null,
        brand: brand.trim() || null,
        basis_unit: unit,
        serving_label: servingLabel.trim(),
        serving_amount: serving,
        ...per100FromServing(perServing, serving),
      }),
    onSuccess: async (food) => {
      await queryClient.invalidateQueries({ queryKey: ['foods'] });
      setCreated(food);
    },
  });

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea}>
        <KeyboardAvoidingView behavior="padding" style={styles.safeArea}>
          <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
            <Pressable accessibilityRole="button" onPress={() => router.back()}>
              <ThemedText type="linkPrimary">Cancel</ThemedText>
            </Pressable>
            <ThemedText type="subtitle">Create a food</ThemedText>
            <ThemedText themeColor="textSecondary">
              Be specific: the more exact the name and detail, the easier it is to find again.
            </ThemedText>

            <Field label="Name" value={name} onChangeText={setName} placeholder="Greek yogurt" />
            <Field label="Detail (variety, flavor, how it is prepared)" value={detail} onChangeText={setDetail} placeholder="plain, 2% fat" />
            <Field label="Brand (optional)" value={brand} onChangeText={setBrand} placeholder="Fage" />

            <View style={styles.rowFields}>
              <View style={styles.grow}>
                <Field label="One serving is" value={servingLabel} onChangeText={setServingLabel} placeholder="1 container" />
              </View>
              <View style={styles.amount}>
                <Field label={`which weighs (${unit})`} value={servingAmount} onChangeText={setServingAmount} placeholder="170" numeric />
              </View>
            </View>
            <View style={styles.rowFields}>
              <Button label="Grams (g)" kind={unit === 'g' ? 'primary' : 'secondary'} onPress={() => setUnit('g')} />
              <Button label="Millilitres (ml)" kind={unit === 'ml' ? 'primary' : 'secondary'} onPress={() => setUnit('ml')} />
            </View>

            <ThemedText type="smallBold">Per serving</ThemedText>
            <View style={styles.rowFields}>
              <View style={styles.grow}>
                <Field label="Calories" value={kcal} onChangeText={setKcal} placeholder="120" numeric />
              </View>
              <View style={styles.grow}>
                <Field label="Protein (g)" value={protein} onChangeText={setProtein} placeholder="17" numeric />
              </View>
            </View>
            <View style={styles.rowFields}>
              <View style={styles.grow}>
                <Field label="Carbs (g)" value={carbs} onChangeText={setCarbs} placeholder="6" numeric />
              </View>
              <View style={styles.grow}>
                <Field label="Fat (g)" value={fat} onChangeText={setFat} placeholder="3" numeric />
              </View>
            </View>

            {valid && caloriesLookOff(perServing) ? (
              <ThemedText themeColor="textSecondary">
                Check the numbers: these calories do not match the protein, carbs, and fat. You can still save.
              </ThemedText>
            ) : null}
            {save.isError ? <ThemedText style={styles.error}>{save.error.message}</ThemedText> : null}

            <Button label={save.isPending ? 'Saving…' : 'Save food'} disabled={!valid || save.isPending} onPress={() => save.mutate()} />
            <Button label="Scan label (coming next)" kind="secondary" disabled onPress={() => {}} />
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
      <PortionSheet food={created} onClose={() => router.back()} onLogged={() => router.back()} />
    </ThemedView>
  );
}

type FieldProps = {
  label: string;
  value: string;
  onChangeText: (text: string) => void;
  placeholder: string;
  numeric?: boolean;
};

function Field({ label, value, onChangeText, placeholder, numeric = false }: FieldProps) {
  const theme = useTheme();
  return (
    <View style={styles.field}>
      <ThemedText type="small" themeColor="textSecondary">
        {label}
      </ThemedText>
      <TextInput
        style={[styles.input, { color: theme.text, backgroundColor: theme.backgroundElement }]}
        value={value}
        onChangeText={onChangeText}
        // Re-read the field when it loses focus, so a missed change event can never save stale text.
        onEndEditing={(event) => onChangeText(event.nativeEvent.text)}
        placeholder={placeholder}
        placeholderTextColor={theme.textSecondary}
        keyboardType={numeric ? 'decimal-pad' : 'default'}
        autoCorrect={false}
        accessibilityLabel={label}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  safeArea: { flex: 1 },
  content: { padding: Spacing.four, gap: Spacing.three },
  rowFields: { flexDirection: 'row', gap: Spacing.three },
  grow: { flex: 1 },
  amount: { width: 140 },
  field: { gap: Spacing.one },
  input: { padding: Spacing.three, borderRadius: Spacing.three, fontSize: 16 },
  error: { color: '#D92D20' },
});
