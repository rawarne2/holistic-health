import { nutrientsFor, type Food } from '@hh/shared';
import { Image } from 'expo-image';
import { Pressable, StyleSheet, View, type ViewStyle } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Radius, Spacing } from '@/constants/theme';
import { useLargeText } from '@/hooks/use-large-text';

type Props = {
  food: Food;
  onPress: () => void;
  /** A label photo to show beside the food, if it has one. */
  thumbnailUri?: string;
  /** Shown under the name in place of "Mine" or "Logged before", e.g. "Estimated". Empty for none. */
  tag?: string;
  /** Whether a food logged before says so. Off in Recents, where every food was. */
  showLoggedBefore?: boolean;
  /** What a tap does, for VoiceOver. */
  hint?: string;
  /** Its place in a list drawn as one card (`groupedRow`). A card of its own without it. */
  shape?: ViewStyle;
};

/** One food in a search or Your foods list: what it is, and calories for a typical amount. */
export function FoodRow({ food, onPress, thumbnailUri, tag: tagOverride, showLoggedBefore = true, hint = 'Choose how much to add', shape }: Props) {
  const largeText = useLargeText();
  const amount = food.serving_amount ?? 100;
  const amountLabel = food.serving_label ?? `100 ${food.basis_unit}`;
  const secondLine = [food.detail, food.brand].filter(Boolean).join(' · ');
  const tag = tagOverride ?? (food.is_mine ? 'Mine' : showLoggedBefore && food.times_logged > 0 ? 'Logged before' : null);
  const kcal = Math.round(nutrientsFor(food, amount).kcal);
  // Spoken as one sentence, e.g. "Greek yogurt, Plain, Fage, 146 calories per 1 cup, Mine".
  const spoken = [food.name, food.detail, food.brand, `${kcal} calories per ${amountLabel}`, tag].filter(Boolean).join(', ');

  return (
    <Pressable accessibilityRole="button" accessibilityLabel={spoken} accessibilityHint={hint} onPress={onPress}>
      {({ pressed }) => (
        <ThemedView
          type={pressed ? 'backgroundSelected' : 'backgroundElement'}
          style={[styles.row, largeText ? styles.stacked : null, shape]}>
          {thumbnailUri ? (
            <Image source={{ uri: thumbnailUri }} style={styles.thumbnail} contentFit="cover" accessibilityLabel={`${food.name} label`} />
          ) : null}
          <View style={largeText ? null : styles.text}>
            <ThemedText type="smallBold" style={styles.name}>
              {food.name}
            </ThemedText>
            {secondLine ? (
              <ThemedText type="small" themeColor="textSecondary" numberOfLines={2}>
                {secondLine}
              </ThemedText>
            ) : null}
            {tag ? (
              <ThemedText type="small" themeColor="textSecondary">
                {tag}
              </ThemedText>
            ) : null}
          </View>
          <View style={largeText ? styles.numbersStacked : styles.numbers}>
            <ThemedText type="smallBold" style={styles.kcal}>
              {kcal} kcal
            </ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              {amountLabel}
            </ThemedText>
          </View>
        </ThemedView>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, padding: Spacing.three, borderRadius: Radius.card },
  // At large text the name gets the whole width, and the numbers go under it.
  stacked: { flexDirection: 'column', alignItems: 'stretch', gap: Spacing.one },
  name: { fontSize: 16 },
  kcal: { fontSize: 16, fontVariant: ['tabular-nums'] },
  thumbnail: { width: 44, height: 56, borderRadius: Spacing.one },
  text: { flex: 1, gap: Spacing.half },
  numbersStacked: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', columnGap: Spacing.two },
  numbers: { alignItems: 'flex-end', gap: Spacing.half },
});
