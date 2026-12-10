import { itemNutrients, type TrayItem } from '@hh/shared';
import { Pressable, StyleSheet, View } from 'react-native';

import { QuestionRow } from '@/components/question-row';
import { IconButton } from '@/components/icon-button';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Radius, Spacing } from '@/constants/theme';

type Props = {
  item: TrayItem;
  /** The tray is saving or deleting: nothing can change. */
  busy: boolean;
  /** This item's answer is being re-matched. */
  answering: boolean;
  onEdit: (item: TrayItem) => void;
  onRemove: (key: string) => void;
  onAnswer: (item: TrayItem, label: string) => void;
  onChangeMatch: (item: TrayItem) => void;
  onScanLabel: (key: string) => void;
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

/**
 * One item in the meal tray: what it is, its calories, Remove, and for AI items the matched food,
 * its question, Change match, and for a packaged estimate an offer to scan its label.
 */
export function TrayItemRow({ item, busy, answering, onEdit, onRemove, onAnswer, onChangeMatch, onScanLabel }: Props) {
  const question = item.capture?.question ?? null;
  // While its answer is re-matched, the row can't be edited, removed or matched to another food: the re-match would overwrite the change.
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
        <IconButton
          icon={{ ios: 'trash', android: 'delete', web: 'delete' }}
          label={`Remove ${item.name}`}
          disabled={locked}
          onPress={() => {
            if (!locked) onRemove(item.key);
          }}
        />
      </View>
      {question ? (
        <QuestionRow
          question={question}
          answer={item.capture?.answer ?? null}
          busy={locked}
          onAnswer={(label) => onAnswer(item, label)}
        />
      ) : null}
      {item.capture ? (
        <Pressable
          accessibilityRole="button"
          disabled={locked}
          onPress={() => {
            if (!locked) onChangeMatch(item);
          }}>
          {/* An estimate has no food yet, so there is nothing to change. */}
          <ThemedText type="linkPrimary">{item.capture.matchedName ? 'Change match' : 'Pick a match'}</ThemedText>
        </Pressable>
      ) : null}
      {item.capture?.packaged && item.numbersFrom === 'estimate' ? (
        <Pressable
          accessibilityRole="button"
          disabled={locked}
          onPress={() => {
            if (!locked) onScanLabel(item.key);
          }}>
          {/* One line, like Change match: linkPrimary's tall line height spreads a wrapped link apart. */}
          <ThemedText type="linkPrimary">Scan its label for exact numbers</ThemedText>
        </Pressable>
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
  item: { gap: Spacing.two, padding: Spacing.three, borderRadius: Radius.card },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  text: { flex: 1 },
});
