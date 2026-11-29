import { itemNutrients, type TrayItem } from '@hh/shared';
import { Pressable, StyleSheet, View } from 'react-native';

import { QuestionRow } from '@/components/question-row';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';

type Props = {
  item: TrayItem;
  /** The tray is saving or deleting: nothing can change. */
  busy: boolean;
  /** This item's answer is being re-matched. */
  answering: boolean;
  onEdit: (item: TrayItem) => void;
  onRemove: (key: string) => void;
  onAnswer: (item: TrayItem, label: string) => void;
};

/** "Bread · whole wheat, toasted": your words for the item. */
function firstLine(item: TrayItem): string {
  return item.detail ? `${item.name} · ${item.detail}` : item.name;
}

/** "2 x 1 large · Egg, whole, cooked, scrambled", "1 bowl · estimated", or just the portion. */
function secondLine(item: TrayItem): string {
  if (item.capture) return `${item.portionLabel} · ${item.capture.matchedName ?? 'estimated'}`;
  return item.numbersFrom === 'estimate' ? `${item.portionLabel} · estimated` : item.portionLabel;
}

/** One item in the meal tray: what it is, its calories, Remove, and for AI items the matched food and its question. */
export function TrayItemRow({ item, busy, answering, onEdit, onRemove, onAnswer }: Props) {
  const question = item.capture?.question ?? null;
  // While its answer is re-matched, the row can't be edited or removed: the re-match would overwrite the change.
  const locked = busy || answering;
  return (
    <ThemedView type="backgroundElement" style={styles.item}>
      <View style={styles.row}>
        <Pressable
          accessibilityRole="button"
          style={styles.text}
          disabled={locked}
          onPress={() => {
            if (!locked) onEdit(item);
          }}>
          <ThemedText type="smallBold">{firstLine(item)}</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            {secondLine(item)}
          </ThemedText>
        </Pressable>
        <ThemedText type="smallBold">{Math.round(itemNutrients(item).kcal)} kcal</ThemedText>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Remove ${item.name}`}
          disabled={locked}
          onPress={() => {
            if (!locked) onRemove(item.key);
          }}>
          <ThemedText type="linkPrimary">Remove</ThemedText>
        </Pressable>
      </View>
      {question ? (
        <QuestionRow
          question={question}
          answer={item.capture?.answer ?? null}
          busy={locked}
          onAnswer={(label) => onAnswer(item, label)}
        />
      ) : null}
      {answering ? (
        <ThemedText type="small" themeColor="textSecondary">
          Finding the right food…
        </ThemedText>
      ) : null}
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  item: { gap: Spacing.two, padding: Spacing.three, borderRadius: Spacing.three },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  text: { flex: 1 },
});
