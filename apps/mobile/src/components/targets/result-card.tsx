import type { CalculatedTargets, TargetAnswers, TargetNumbers } from '@hh/shared';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/button';
import { NumberField } from '@/components/targets/number-field';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Radius, Spacing } from '@/constants/theme';
import { isCustom, macroSumText, workedOut, type NumberField as Field, type NumbersText } from '@/lib/targets-form';

type Props = {
  answers: TargetAnswers;
  calculated: CalculatedTargets;
  /** The four numbers as shown: calculated, or as edited. */
  text: NumbersText;
  /** The numbers read from `text`, or null when one cannot be saved. */
  numbers: TargetNumbers | null;
  /** Why `numbers` is null. */
  error: string | null;
  onChangeNumber: (field: Field, text: string) => void;
  onUseCalculated: () => void;
};

/** Your daily numbers, each editable, and how they were worked out. */
export function ResultCard({ answers, calculated, text, numbers, error, onChangeNumber, onUseCalculated }: Props) {
  const field = (name: Field, label: string) => (
    <NumberField label={label} value={text[name]} onChangeText={(value) => onChangeNumber(name, value)} fill="backgroundSelected" />
  );
  const custom = !numbers || isCustom(numbers, calculated);
  const macroSum = numbers && macroSumText(numbers);

  return (
    <ThemedView type="backgroundElement" style={styles.card}>
      <ThemedText type="heading" accessibilityRole="header">
        Your daily targets
      </ThemedText>
      <View style={styles.row}>
        {field('kcal', 'Calories (kcal)')}
        {field('protein_g', 'Protein (g)')}
      </View>
      <View style={styles.row}>
        {field('carbs_g', 'Carbs (g)')}
        {field('fat_g', 'Fat (g)')}
      </View>
      {error ? <ThemedText themeColor="danger">{error}</ThemedText> : null}
      {macroSum ? <ThemedText themeColor="textSecondary">{macroSum}</ThemedText> : null}
      {custom ? (
        <Button label="Use the calculated numbers" kind="secondary" onPress={onUseCalculated} />
      ) : null}

      <View style={styles.workedOut}>
        <ThemedText type="smallBold" accessibilityRole="header">
          How this was worked out
        </ThemedText>
        {workedOut(calculated, answers, custom).map((line) => (
          <ThemedText key={line} type="small" themeColor="textSecondary">
            {line}
          </ThemedText>
        ))}
      </View>

      <ThemedText type="small" themeColor="textSecondary">
        An estimate for healthy adults, not medical advice. Talk to a doctor first if you&apos;re pregnant or breastfeeding,
        have a medical condition, or have had an eating disorder.
      </ThemedText>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  card: { padding: Spacing.three, borderRadius: Radius.card, gap: Spacing.three },
  row: { flexDirection: 'row', gap: Spacing.three },
  workedOut: { gap: Spacing.one },
});
