import {
  caloriesLookOff,
  COOKED_KIND_INFO,
  COOKED_KINDS,
  micronutrientsPer100,
  MICRONUTRIENT_DECIMALS,
  per100FromServing,
  perServing,
  prefillCookedKind,
  type LabelDraft,
  type SoldState,
  type StoredCookedKind,
} from '@hh/shared';
import { Image } from 'expo-image';
import { useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/button';
import { Chip } from '@/components/chip';
import { FormField } from '@/components/form-field';
import { NutrientFields } from '@/components/nutrient-fields';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import type { FoodToEdit, FoodValues } from '@/lib/my-foods';
import { nutrientTextFrom, readNutrients } from '@/lib/nutrient-form';

/** The form's fields as text, exactly as typed. */
export type FoodFormText = {
  name: string;
  detail: string;
  brand: string;
  servingLabel: string;
  servingAmount: string;
  unit: 'g' | 'ml';
  kcal: string;
  protein: string;
  carbs: string;
  fat: string;
  satFat: string;
  fiber: string;
  sugar: string;
  sodium: string;
};

export type FoodFieldKey = Exclude<keyof FoodFormText, 'unit'>;

const EMPTY: FoodFormText = {
  name: '',
  detail: '',
  brand: '',
  servingLabel: '',
  servingAmount: '',
  unit: 'g',
  kcal: '',
  protein: '',
  carbs: '',
  fat: '',
  satFat: '',
  fiber: '',
  sugar: '',
  sodium: '',
};

const text = (value: number | string | null) => (value === null ? '' : String(value));

/** Prefills the form from what the AI read on a label; anything it could not read stays blank. */
export function formTextFromLabel(draft: LabelDraft): Partial<FoodFormText> {
  return {
    name: text(draft.product_name),
    brand: text(draft.brand),
    servingLabel: text(draft.serving_label),
    servingAmount: text(draft.serving_amount),
    unit: draft.serving_unit ?? 'g',
    kcal: text(draft.kcal),
    protein: text(draft.protein_g),
    carbs: text(draft.carbs_g),
    fat: text(draft.fat_g),
    satFat: text(draft.sat_fat_g),
    fiber: text(draft.fiber_g),
    sugar: text(draft.sugar_g),
    sodium: text(draft.sodium_mg),
  };
}

/**
 * Prefills the form from one of your foods, per serving. Each number is one that converts back to exactly what is stored,
 * so saving it again unchanged changes nothing.
 */
export function formFromFood(food: FoodToEdit): Pick<Props, 'initial' | 'micronutrients' | 'cooksLike'> {
  const amount = food.serving_amount ?? 100;
  const each = (per100: number | null) => (per100 === null ? '' : String(perServing(per100, amount)));
  return {
    initial: {
      name: food.name,
      detail: text(food.detail),
      brand: text(food.brand),
      servingLabel: food.serving_label ?? `${amount} ${food.basis_unit}`,
      servingAmount: String(amount),
      unit: food.basis_unit,
      kcal: each(food.kcal_per_100),
      protein: each(food.protein_g_per_100),
      carbs: each(food.carbs_g_per_100),
      fat: each(food.fat_g_per_100),
      satFat: each(food.sat_fat_g_per_100),
      fiber: each(food.fiber_g_per_100),
      sugar: each(food.sugar_g_per_100),
      sodium: each(food.sodium_mg_per_100),
    },
    micronutrients: Object.fromEntries(
      Object.entries(food.micronutrients).map(([key, per100]) => [key, perServing(per100, amount, MICRONUTRIENT_DECIMALS)]),
    ),
    cooksLike: food.cooked_kind,
  };
}

/** The fields a reviewer should check: required ones the AI left blank, and the name if it found none. */
export function fieldsToCheck(draft: LabelDraft): FoodFieldKey[] {
  const pairs: [FoodFieldKey, unknown][] = [
    ['name', draft.product_name],
    ['servingLabel', draft.serving_label],
    ['servingAmount', draft.serving_amount],
    ['kcal', draft.kcal],
    ['protein', draft.protein_g],
    ['carbs', draft.carbs_g],
    ['fat', draft.fat_g],
  ];
  return pairs.filter(([, value]) => value === null).map(([key]) => key);
}

/** Blank counts as zero for the main macros; anything that is not a number is NaN. */
const required = (value: string) => (value.trim() === '' ? 0 : Number(value.trim()));
/** Blank means "not on the label" for the extra nutrients. */
const optional = (value: string) => (value.trim() === '' ? null : Number(value.trim()));

type Props = {
  initial?: Partial<FoodFormText>;
  needsCheck?: FoodFieldKey[];
  /** The label photo to check the numbers against, shown above the fields. */
  photoUri?: string | null;
  saveLabel: string;
  saving: boolean;
  error: string | null;
  onSave: (values: FoodValues) => void;
  /** Extra buttons under Save, such as "Scan a label instead". */
  footer?: ReactNode;
  /**
   * Show example values ("Greek yogurt", "170") in empty fields. Turn off when reviewing a scanned
   * label, where an example could be mistaken for something that was read.
   */
  showExamples?: boolean;
  /** What the label reader said about how the food is sold; prefills "Cooks like". */
  soldState?: SoldState | null;
  /** The vitamins and minerals known at the start, per serving. */
  micronutrients?: LabelDraft['micronutrients'];
  /** Those were read from a photo of the label just now. */
  scanned?: boolean;
  /** What the food was saved with. Without it, "Cooks like" follows the name. */
  cooksLike?: StoredCookedKind | null;
};

export function FoodForm({
  initial,
  needsCheck = [],
  photoUri,
  saveLabel,
  saving,
  error,
  onSave,
  footer,
  showExamples = true,
  soldState = null,
  micronutrients,
  scanned = micronutrients !== undefined,
  cooksLike = null,
}: Props) {
  const [form, setForm] = useState<FoodFormText>({ ...EMPTY, ...initial });
  const set = (key: keyof FoodFormText) => (value: string) => setForm((current) => ({ ...current, [key]: value }));

  const [nutrientText, setNutrientText] = useState(() => nutrientTextFrom(micronutrients));

  const serving = Number(form.servingAmount.trim());
  const nutrients = readNutrients(nutrientText, serving);
  const perServing = {
    kcal: required(form.kcal),
    protein_g: required(form.protein),
    carbs_g: required(form.carbs),
    fat_g: required(form.fat),
    sat_fat_g: optional(form.satFat),
    fiber_g: optional(form.fiber),
    sugar_g: optional(form.sugar),
    sodium_mg: optional(form.sodium),
  };
  // "Cooks like" follows the name until you pick one yourself.
  const [chosenKind, setChosenKind] = useState<StoredCookedKind | null>(cooksLike);
  const kcalPer100 = Number.isFinite(serving) && serving > 0 && Number.isFinite(perServing.kcal) ? (perServing.kcal * 100) / serving : 0;
  const cookedKind = chosenKind ?? prefillCookedKind(soldState, form.name, kcalPer100);
  const numbersValid = Object.values(perServing).every((value) => value === null || (Number.isFinite(value) && value >= 0));
  const valid =
    form.name.trim().length >= 2 &&
    form.servingLabel.trim() !== '' &&
    Number.isFinite(serving) &&
    serving > 0 &&
    form.kcal.trim() !== '' &&
    numbersValid &&
    nutrients.problems.length === 0;

  function save() {
    onSave({
      name: form.name.trim(),
      detail: form.detail.trim() || null,
      brand: form.brand.trim() || null,
      basis_unit: form.unit,
      serving_label: form.servingLabel.trim(),
      serving_amount: serving,
      ...per100FromServing(perServing, serving),
      cooked_kind: cookedKind,
      micronutrients: micronutrientsPer100(nutrients.amounts, serving),
    });
  }

  const field = (key: FoodFieldKey, label: string, placeholder: string, numeric = false) => (
    <FormField
      label={label}
      value={form[key]}
      onChangeText={set(key)}
      placeholder={showExamples ? `e.g. ${placeholder}` : ''}
      numeric={numeric}
      flagged={needsCheck.includes(key) && form[key].trim() === ''}
    />
  );

  return (
    <View style={styles.form}>
      {photoUri ? <Image source={{ uri: photoUri }} style={styles.photo} contentFit="contain" accessibilityLabel="Nutrition label photo" /> : null}

      {field('name', 'Name', 'Greek yogurt')}
      {field('detail', 'Detail (variety, flavor, how it is prepared)', 'plain, 2% fat')}
      {field('brand', 'Brand (optional)', 'Fage')}

      <View style={styles.row}>
        <View style={styles.grow}>{field('servingLabel', 'One serving is', '1 container')}</View>
        <View style={styles.amount}>{field('servingAmount', `which weighs (${form.unit})`, '170', true)}</View>
      </View>
      <View style={styles.chips}>
        <Chip label="Grams (g)" selected={form.unit === 'g'} onPress={() => set('unit')('g')} />
        <Chip label="Millilitres (ml)" selected={form.unit === 'ml'} onPress={() => set('unit')('ml')} />
      </View>

      <ThemedText type="smallBold">Per serving</ThemedText>
      <View style={styles.row}>
        <View style={styles.grow}>{field('kcal', 'Calories', '120', true)}</View>
        <View style={styles.grow}>{field('protein', 'Protein (g)', '17', true)}</View>
      </View>
      <View style={styles.row}>
        <View style={styles.grow}>{field('carbs', 'Carbs (g)', '6', true)}</View>
        <View style={styles.grow}>{field('fat', 'Fat (g)', '3', true)}</View>
      </View>

      <ThemedText type="smallBold">More from the label (optional)</ThemedText>
      <View style={styles.row}>
        <View style={styles.grow}>{field('satFat', 'Saturated fat (g)', '1', true)}</View>
        <View style={styles.grow}>{field('fiber', 'Fiber (g)', '0', true)}</View>
      </View>
      <View style={styles.row}>
        <View style={styles.grow}>{field('sugar', 'Sugar (g)', '5', true)}</View>
        <View style={styles.grow}>{field('sodium', 'Sodium (mg)', '65', true)}</View>
      </View>

      <NutrientFields
        value={nutrientText}
        onChange={(key, value) => setNutrientText((current) => ({ ...current, [key]: value }))}
        problems={nutrients.problems}
        scanned={scanned}
      />

      <View style={styles.field}>
        <ThemedText type="smallBold">Cooks like</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          For food sold dry or unpopped: lets you log it by the cooked amount. The numbers still come from the label.
        </ThemedText>
        <View style={styles.chips}>
          {([...COOKED_KINDS, 'none'] as const).map((kind) => (
            <Chip
              key={kind}
              label={kind === 'none' ? 'None' : COOKED_KIND_INFO[kind].name}
              selected={cookedKind === kind}
              onPress={() => setChosenKind(kind)}
            />
          ))}
        </View>
      </View>

      {valid && caloriesLookOff(perServing) ? (
        <ThemedText themeColor="textSecondary">
          Check the numbers: these calories do not match the protein, carbs, and fat. You can still save.
        </ThemedText>
      ) : null}
      {error ? <ThemedText themeColor="danger">{error}</ThemedText> : null}

      <Button label={saving ? 'Saving…' : saveLabel} disabled={!valid || saving} onPress={save} />
      {footer}
    </View>
  );
}

const styles = StyleSheet.create({
  form: { gap: Spacing.three },
  photo: { width: '100%', height: 220, borderRadius: Spacing.three },
  row: { flexDirection: 'row', gap: Spacing.three },
  grow: { flex: 1 },
  amount: { width: 140 },
  field: { gap: Spacing.one },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
});
