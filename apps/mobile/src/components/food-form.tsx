import {
  caloriesLookOff,
  COOKED_KIND_INFO,
  COOKED_KINDS,
  per100FromServing,
  prefillCookedKind,
  type ExtraPer100,
  type LabelDraft,
  type Per100,
  type SoldState,
  type StoredCookedKind,
} from '@hh/shared';
import { Image } from 'expo-image';
import { useState, type ReactNode } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';

import { Button } from '@/components/button';
import { Chip } from '@/components/chip';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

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

/** What a valid form saves: the food's identity, its serving, and nutrients per 100 g or ml. */
export type FoodFormValues = Per100 &
  ExtraPer100 & {
    name: string;
    detail: string | null;
    brand: string | null;
    basis_unit: 'g' | 'ml';
    serving_label: string;
    serving_amount: number;
    cooked_kind: StoredCookedKind;
  };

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
  onSave: (values: FoodFormValues) => void;
  /** Extra buttons under Save, such as "Scan a label instead". */
  footer?: ReactNode;
  /**
   * Show example values ("Greek yogurt", "170") in empty fields. Turn off when reviewing a scanned
   * label, where an example could be mistaken for something that was read.
   */
  showExamples?: boolean;
  /** What the label reader said about how the food is sold; prefills "Cooks like". */
  soldState?: SoldState | null;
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
}: Props) {
  const [form, setForm] = useState<FoodFormText>({ ...EMPTY, ...initial });
  const set = (key: keyof FoodFormText) => (value: string) => setForm((current) => ({ ...current, [key]: value }));

  const serving = Number(form.servingAmount.trim());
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
  const [chosenKind, setChosenKind] = useState<StoredCookedKind | null>(null);
  const kcalPer100 = Number.isFinite(serving) && serving > 0 && Number.isFinite(perServing.kcal) ? (perServing.kcal * 100) / serving : 0;
  const cookedKind = chosenKind ?? prefillCookedKind(soldState, form.name, kcalPer100);
  const numbersValid = Object.values(perServing).every((value) => value === null || (Number.isFinite(value) && value >= 0));
  const valid =
    form.name.trim().length >= 2 &&
    form.servingLabel.trim() !== '' &&
    Number.isFinite(serving) &&
    serving > 0 &&
    form.kcal.trim() !== '' &&
    numbersValid;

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
    });
  }

  const field = (key: FoodFieldKey, label: string, placeholder: string, numeric = false) => (
    <Field
      label={label}
      value={form[key]}
      onChangeText={set(key)}
      placeholder={showExamples ? placeholder : ''}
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
      <View style={styles.row}>
        <Button label="Grams (g)" kind={form.unit === 'g' ? 'primary' : 'secondary'} onPress={() => set('unit')('g')} />
        <Button label="Millilitres (ml)" kind={form.unit === 'ml' ? 'primary' : 'secondary'} onPress={() => set('unit')('ml')} />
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
      {error ? <ThemedText style={styles.error}>{error}</ThemedText> : null}

      <Button label={saving ? 'Saving…' : saveLabel} disabled={!valid || saving} onPress={save} />
      {footer}
    </View>
  );
}

type FieldProps = {
  label: string;
  value: string;
  onChangeText: (text: string) => void;
  placeholder: string;
  numeric: boolean;
  flagged: boolean;
};

function Field({ label, value, onChangeText, placeholder, numeric, flagged }: FieldProps) {
  const theme = useTheme();
  return (
    <View style={styles.field}>
      <ThemedText type="small" themeColor={flagged ? undefined : 'textSecondary'} style={flagged ? styles.flagged : null}>
        {flagged ? `${label} · check the label` : label}
      </ThemedText>
      <TextInput
        style={[
          styles.input,
          { color: theme.text, backgroundColor: theme.backgroundElement },
          flagged ? styles.flaggedInput : null,
        ]}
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
  form: { gap: Spacing.three },
  photo: { width: '100%', height: 220, borderRadius: Spacing.three },
  row: { flexDirection: 'row', gap: Spacing.three },
  grow: { flex: 1 },
  amount: { width: 140 },
  field: { gap: Spacing.one },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  input: { padding: Spacing.three, borderRadius: Spacing.three, fontSize: 16 },
  flagged: { color: '#B54708' },
  flaggedInput: { borderWidth: 1, borderColor: '#B54708' },
  error: { color: '#D92D20' },
});
