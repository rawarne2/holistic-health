import { STORED_MICRONUTRIENTS, type StoredMicronutrientKey } from '@hh/shared';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Button } from '@/components/button';
import { FormField } from '@/components/form-field';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useLargeText } from '@/hooks/use-large-text';
import { filledText, type NutrientText } from '@/lib/nutrient-form';

/** The four every US label prints. */
const COMMON: readonly StoredMicronutrientKey[] = ['vitamin_d_mcg', 'calcium_mg', 'iron_mg', 'potassium_mg'];

type Props = {
  value: NutrientText;
  onChange: (key: StoredMicronutrientKey, text: string) => void;
  /** Those that cannot be saved as typed. The section stays open while there are any. */
  problems: readonly StoredMicronutrientKey[];
  /** The values came from a photo of the label. */
  scanned: boolean;
};

/**
 * The vitamins and minerals of the food form, per serving. Closed at first; then it lists what is filled in, so numbers
 * read from a label are never saved unseen.
 */
export function NutrientFields({ value, onChange, problems, scanned }: Props) {
  const [open, setOpen] = useState(false);
  // It opens for a problem and stays open once that is solved, so it never closes under the field you are typing in.
  if (problems.length > 0 && !open) setOpen(true);
  const [all, setAll] = useState(false);
  // The ones filled in at the start show without asking for all, and stay when you empty them.
  const [found] = useState(() => new Set(Object.keys(value)));
  const largeText = useLargeText();
  const filled = filledText(value);

  const first = COMMON.map((key) => STORED_MICRONUTRIENTS.find((nutrient) => nutrient.key === key)!);
  const rest = STORED_MICRONUTRIENTS.filter(({ key }) => !COMMON.includes(key));
  const shown = [...first, ...rest.filter(({ key }) => all || found.has(key) || problems.includes(key))];

  return (
    <View style={styles.section}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Vitamins and minerals, optional${filled && !open ? `. ${filled}` : ''}`}
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen(!open)}
        style={styles.header}>
        <ThemedText type="smallBold">Vitamins and minerals (optional)</ThemedText>
        <ThemedText type="linkPrimary">{open ? 'Hide' : 'Show'}</ThemedText>
      </Pressable>
      {open ? (
        <>
          <ThemedText type="small" themeColor="textSecondary">
            Per serving. Leave blank what the label does not list.
            {scanned ? ' Where it prints only a percentage, the amount is worked out from the Daily Value.' : null}
          </ThemedText>
          <View style={styles.fields}>
            {shown.map(({ key, label, unit }) => (
              <View key={key} style={largeText ? styles.wide : styles.half}>
                <FormField
                  label={`${label} (${unit})`}
                  value={value[key] ?? ''}
                  onChangeText={(text) => onChange(key, text)}
                  placeholder=""
                  numeric
                  flagged={problems.includes(key)}
                />
              </View>
            ))}
          </View>
          {all ? null : <Button label="More vitamins and minerals" kind="secondary" onPress={() => setAll(true)} />}
        </>
      ) : filled ? (
        <ThemedText type="small" themeColor="textSecondary">
          {filled}
        </ThemedText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: Spacing.two },
  header: { minHeight: 44, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: Spacing.three },
  // A long name wraps, so the boxes of a row line up at the bottom.
  fields: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-end', columnGap: Spacing.three, rowGap: Spacing.three },
  half: { flexBasis: '40%', flexGrow: 1 },
  wide: { flexBasis: '100%' },
});
