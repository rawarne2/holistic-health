import { nutrientsFor, type Food } from '@hh/shared';
import { Image } from 'expo-image';
import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';

type Props = {
  food: Food;
  onPress: () => void;
  /** A label photo to show beside the food, if it has one. */
  thumbnailUri?: string;
};

/** One food in a search or My foods list: what it is, and calories for a typical amount. */
export function FoodRow({ food, onPress, thumbnailUri }: Props) {
  const amount = food.serving_amount ?? 100;
  const amountLabel = food.serving_label ?? `100 ${food.basis_unit}`;
  const secondLine = [food.detail, food.brand].filter(Boolean).join(' · ');
  const tag = food.is_mine ? 'Mine' : food.times_logged > 0 ? 'Logged before' : null;

  return (
    <Pressable accessibilityRole="button" onPress={onPress}>
      <ThemedView type="backgroundElement" style={styles.row}>
        {thumbnailUri ? (
          <Image source={{ uri: thumbnailUri }} style={styles.thumbnail} contentFit="cover" accessibilityLabel={`${food.name} label`} />
        ) : null}
        <View style={styles.text}>
          <ThemedText type="smallBold">{food.name}</ThemedText>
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
        <View style={styles.numbers}>
          <ThemedText type="smallBold">{Math.round(nutrientsFor(food, amount).kcal)} kcal</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            {amountLabel}
          </ThemedText>
        </View>
      </ThemedView>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: Spacing.three, padding: Spacing.three, borderRadius: Spacing.three },
  thumbnail: { width: 44, height: 56, borderRadius: Spacing.one },
  text: { flex: 1, gap: Spacing.half },
  numbers: { alignItems: 'flex-end', gap: Spacing.half },
});
