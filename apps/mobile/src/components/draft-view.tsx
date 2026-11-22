import { itemCountLabel, itemNutrients, trayTotals, type CaptureDraft, type TrayItem } from '@hh/shared';
import { useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';

import { Button } from '@/components/button';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

/** What a recognised meal needs to be edited and logged from the capture screen. */
export type ItemsEditor = {
  /** The recognised items as you have edited them so far. */
  items: TrayItem[];
  /** How many recognised items could be logged at all; 0 means none could. */
  recognisedCount: number;
  onChangeAmount: (item: TrayItem) => void;
  onRename: (key: string, name: string) => void;
  onRemove: (key: string) => void;
  /** Logs the items right away, as their own entry. */
  onLogNow: () => void;
  /** Puts the items in the tray so you can add other foods. */
  onAddMore: () => void;
  /** True while logging, so nothing can be changed or logged twice. */
  busy: boolean;
  error: string | null;
  /** True while the tray holds a logged meal being edited, so Add more joins that meal. */
  addsToEditedMeal: boolean;
};

type Props = {
  draft: CaptureDraft;
  /** Makes recognised food editable and loggable. Without it, food is shown read-only. */
  editor?: ItemsEditor;
};

/**
 * A draft returned by the capture API. Recognised food can be edited, then logged now or
 * added to the tray; workouts and questions are shown read-only for now.
 */
export function DraftView({ draft, editor }: Props) {
  if (draft.kind === 'meal' && draft.meal && editor) {
    return <EditableItems editor={editor} />;
  }

  if (draft.kind === 'meal' && draft.meal) {
    return (
      <ThemedView type="backgroundElement" style={styles.card}>
        <ThemedText type="smallBold">Found {itemCountLabel(draft.meal.items.length)}</ThemedText>
        {draft.meal.items.map((item, index) => (
          <ThemedText key={`${item.name}-${index}`}>
            {item.quantity} {item.unit} {item.name}: {Math.round(item.kcal)} kcal (estimated)
          </ThemedText>
        ))}
      </ThemedView>
    );
  }

  if (draft.kind === 'workout' && draft.workout) {
    return (
      <ThemedView type="backgroundElement" style={styles.card}>
        <ThemedText type="smallBold">Workout</ThemedText>
        {draft.workout.exercises.map((exercise, index) => (
          <ThemedText key={`${exercise.name}-${index}`}>
            {exercise.name}
            {exercise.sets.length > 0
              ? `: ${exercise.sets
                  .map((set) => `${set.reps ?? '?'} reps${set.weight === null ? '' : ` at ${set.weight} ${set.weight_unit}`}`)
                  .join(', ')}`
              : ' (no sets yet)'}
          </ThemedText>
        ))}
      </ThemedView>
    );
  }

  return (
    <ThemedView type="backgroundElement" style={styles.card}>
      <ThemedText>{draft.question ?? 'Could not tell what that was.'}</ThemedText>
    </ThemedView>
  );
}

function EditableItems({ editor }: { editor: ItemsEditor }) {
  const { items, recognisedCount, busy } = editor;

  if (recognisedCount === 0) {
    return (
      <ThemedView type="backgroundElement" style={styles.card}>
        <ThemedText>None of the food found can be logged. Try another photo or type what you ate.</ThemedText>
      </ThemedView>
    );
  }

  const count = items.length;
  const totals = trayTotals(items);
  const one = count === 1;

  return (
    <View style={styles.stack}>
      <ThemedText type="smallBold">{count === 0 ? 'Nothing left to log' : `Found ${itemCountLabel(count)}`}</ThemedText>
      {count === 0 ? (
        <ThemedText themeColor="textSecondary">Take another photo or type what you ate.</ThemedText>
      ) : (
        <>
          {items.map((item) => (
            <ItemRow
              key={item.key}
              item={item}
              busy={busy}
              onChangeAmount={editor.onChangeAmount}
              onRename={editor.onRename}
              onRemove={editor.onRemove}
            />
          ))}
          {one ? null : (
            <ThemedText themeColor="textSecondary">
              Total {Math.round(totals.kcal)} kcal · {totals.protein_g} g protein · {totals.carbs_g} g carbs ·{' '}
              {totals.fat_g} g fat
            </ThemedText>
          )}
          <ThemedText type="small" themeColor="textSecondary">
            {one
              ? 'The numbers are an AI estimate. Tap the item to change the amount.'
              : 'The numbers are AI estimates. Tap an item to change its amount.'}
          </ThemedText>
        </>
      )}

      {editor.error ? <ThemedText style={styles.error}>{editor.error}</ThemedText> : null}

      <Button label={busy ? 'Logging…' : 'Log now'} disabled={count === 0 || busy} onPress={editor.onLogNow} />
      <Button label="Add more" kind="secondary" disabled={count === 0 || busy} onPress={editor.onAddMore} />
      {editor.addsToEditedMeal && count > 0 ? (
        <ThemedText type="small" themeColor="textSecondary">
          Add more puts {one ? 'it' : 'them'} in the meal you are editing. Log now logs {one ? 'it' : 'them'} on{' '}
          {one ? 'its' : 'their'} own.
        </ThemedText>
      ) : null}
    </View>
  );
}

function ItemRow({
  item,
  busy,
  onChangeAmount,
  onRename,
  onRemove,
}: {
  item: TrayItem;
  busy: boolean;
  onChangeAmount: (item: TrayItem) => void;
  onRename: (key: string, name: string) => void;
  onRemove: (key: string) => void;
}) {
  const theme = useTheme();
  const [renaming, setRenaming] = useState(false);
  const [name, setName] = useState(item.name);

  function startRename() {
    setName(item.name);
    setRenaming(true);
  }

  function finishRename() {
    onRename(item.key, name);
    setRenaming(false);
  }

  return (
    <ThemedView type="backgroundElement" style={styles.item}>
      <View style={styles.itemTop}>
        {renaming ? (
          <View style={styles.itemText}>
            <TextInput
              style={[styles.nameInput, { color: theme.text, backgroundColor: theme.background }]}
              value={name}
              onChangeText={setName}
              onSubmitEditing={finishRename}
              onBlur={finishRename}
              autoFocus
              selectTextOnFocus
              returnKeyType="done"
              accessibilityLabel="Item name"
            />
          </View>
        ) : (
          <Pressable
            accessibilityRole="button"
            accessibilityHint="Changes the amount"
            style={styles.itemText}
            disabled={busy}
            onPress={() => onChangeAmount(item)}>
            <ThemedText type="smallBold">{item.name}</ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              {item.portionLabel}
              {item.numbersFrom === 'estimate' ? ' · estimated' : ''}
            </ThemedText>
          </Pressable>
        )}
        <ThemedText type="smallBold">{Math.round(itemNutrients(item).kcal)} kcal</ThemedText>
      </View>
      <View style={styles.itemActions}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={renaming ? 'Done renaming' : `Rename ${item.name}`}
          disabled={busy}
          onPress={renaming ? finishRename : startRename}>
          <ThemedText type="linkPrimary">{renaming ? 'Done' : 'Rename'}</ThemedText>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Remove ${item.name}`}
          disabled={busy}
          onPress={() => onRemove(item.key)}>
          <ThemedText type="linkPrimary">Remove</ThemedText>
        </Pressable>
      </View>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  stack: { gap: Spacing.three },
  card: { padding: Spacing.three, borderRadius: Spacing.three, gap: Spacing.two },
  item: { padding: Spacing.three, borderRadius: Spacing.three, gap: Spacing.two },
  itemTop: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  itemText: { flex: 1, gap: Spacing.half },
  itemActions: { flexDirection: 'row', gap: Spacing.four },
  nameInput: { paddingHorizontal: Spacing.two, paddingVertical: Spacing.one, borderRadius: Spacing.two, fontSize: 16 },
  error: { color: '#D92D20' },
});
