import { itemCountLabel, mealTypeForHour, renameTrayItem, trayItemsFromDraft, type Food, type TrayItem } from '@hh/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import * as ImagePicker from 'expo-image-picker';
import { router, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, TextInput } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/button';
import { DraftView } from '@/components/draft-view';
import { PortionSheet } from '@/components/portion-sheet';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { newTrayKey, useTray } from '@/ctx/tray';
import { useTheme } from '@/hooks/use-theme';
import { postCapture } from '@/lib/api';
import { prepareImage } from '@/lib/image';
import { saveMeal } from '@/lib/meals';

/** A recognised item as a food the portion sheet can edit (as in the tray screen). */
function asFood(item: TrayItem): Food {
  return {
    id: item.foodId ?? item.key,
    name: item.name,
    detail: item.detail,
    brand: item.brand,
    source: item.numbersFrom === 'database' ? 'usda_sr_legacy' : 'manual',
    basis_unit: item.basisUnit,
    ...item.per100,
    // No serving chip: the sheet already starts on the item's current label and amount.
    serving_label: null,
    serving_amount: null,
    label_photo_path: null,
    is_mine: false,
    times_logged: 0,
    last_logged_at: null,
  };
}

/** The sheet's result keeps the original's origin: a recognised item has no food id and stays an estimate. */
function keepOrigin(edited: TrayItem, original: TrayItem): TrayItem {
  return { ...edited, foodId: original.foodId, numbersFrom: original.numbersFrom };
}

/** "Apple logged." or "3 items logged." */
function loggedMessage(items: TrayItem[]): string {
  return items.length === 1 ? `${items[0].name} logged.` : `${itemCountLabel(items.length)} logged.`;
}

export default function CaptureScreen() {
  const theme = useTheme();
  // "text" to type or dictate what you ate; anything else is a photo of a meal.
  const { mode } = useLocalSearchParams<{ mode?: string }>();
  const textMode = mode === 'text';
  const queryClient = useQueryClient();
  const [text, setText] = useState('');
  const [photoError, setPhotoError] = useState<string | null>(null);
  const { tray, dispatch } = useTray();
  // Recognised items as you edit them. Matching them to database foods comes later; for now they are estimates.
  const [items, setItems] = useState<TrayItem[]>([]);
  const [recognisedCount, setRecognisedCount] = useState(0);
  const [editing, setEditing] = useState<TrayItem | null>(null);
  const note = text.trim();

  // Set synchronously on tap, so a quick double tap can't log twice before the button disables.
  const saving = useRef(false);
  const logNow = useMutation({
    // Always a new entry, even while the tray is editing a logged meal: that edit is left alone.
    mutationFn: (toLog: TrayItem[]) => {
      const now = new Date();
      return saveMeal({ mealId: null, eatenAt: now, mealType: mealTypeForHour(now.getHours()), items: toLog });
    },
    onSuccess: (_mealId, toLog) => {
      void queryClient.invalidateQueries({ queryKey: ['meals'] });
      void queryClient.invalidateQueries({ queryKey: ['foods'] });
      router.back();
      Alert.alert(loggedMessage(toLog));
    },
    onSettled: () => {
      saving.current = false;
    },
  });

  const capture = useMutation({
    mutationFn: postCapture,
    onSuccess: (draft) => {
      const recognised = draft.kind === 'meal' && draft.meal ? trayItemsFromDraft(draft.meal, newTrayKey) : [];
      setItems(recognised);
      setRecognisedCount(recognised.length);
      setEditing(null);
      logNow.reset();
    },
  });
  const busy = capture.isPending || logNow.isPending;

  function startLogNow() {
    if (saving.current || items.length === 0) return;
    saving.current = true;
    logNow.mutate(items);
  }

  function addMore() {
    if (busy || items.length === 0) return;
    // While editing a logged meal, these join it, like any other food you add.
    dispatch({ type: 'add', items });
    router.back();
  }

  async function captureFrom(source: 'camera' | 'library') {
    setPhotoError(null);
    try {
      if (source === 'camera') {
        const permission = await ImagePicker.requestCameraPermissionsAsync();
        if (!permission.granted) {
          setPhotoError('Camera access is off. Turn it on in Settings to take photos.');
          return;
        }
      }
      const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 1 };
      const result =
        source === 'camera'
          ? await ImagePicker.launchCameraAsync(options)
          : await ImagePicker.launchImageLibraryAsync(options);
      if (result.canceled || result.assets.length === 0) {
        return;
      }
      const image = await prepareImage(result.assets[0]);
      capture.mutate({ image });
    } catch (error) {
      setPhotoError(error instanceof Error ? error.message : 'Could not use that photo.');
    }
  }

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <Pressable accessibilityRole="button" onPress={() => router.back()}>
            <ThemedText type="linkPrimary">Close</ThemedText>
          </Pressable>
          {textMode ? (
            <>
              <ThemedText type="subtitle">Describe what you ate</ThemedText>
              <TextInput
                style={[styles.input, { color: theme.text, backgroundColor: theme.backgroundElement }]}
                value={text}
                onChangeText={setText}
                placeholder="e.g. two eggs and toast"
                placeholderTextColor={theme.textSecondary}
                accessibilityLabel="What you ate"
                autoFocus
                multiline
              />
              <ThemedText type="small" themeColor="textSecondary">
                Tip: tap the mic on your keyboard to say it instead of typing.
              </ThemedText>
              <Button label="Find foods" disabled={note === '' || busy} onPress={() => capture.mutate({ text: note })} />
            </>
          ) : (
            <>
              <ThemedText type="subtitle">Photo of meal</ThemedText>
              <ThemedText themeColor="textSecondary">Photograph a meal or a gym machine.</ThemedText>
              <Button label="Take a photo" disabled={busy} onPress={() => captureFrom('camera')} />
              <Button label="Choose a photo" disabled={busy} onPress={() => captureFrom('library')} />
            </>
          )}

          {capture.isPending ? <ThemedText themeColor="textSecondary">Reading your capture…</ThemedText> : null}
          {photoError ? <ThemedText style={styles.error}>{photoError}</ThemedText> : null}
          {capture.isError ? <ThemedText style={styles.error}>{capture.error.message}</ThemedText> : null}
          {capture.data ? (
            <DraftView
              draft={capture.data}
              editor={{
                items,
                recognisedCount,
                onChangeAmount: (item) => {
                  if (!busy) setEditing(item);
                },
                onRename: (key, name) =>
                  setItems((current) => current.map((item) => (item.key === key ? renameTrayItem(item, name) : item))),
                onRemove: (key) => setItems((current) => current.filter((item) => item.key !== key)),
                onLogNow: startLogNow,
                onAddMore: addMore,
                busy: logNow.isPending,
                error: logNow.isError ? logNow.error.message : null,
                addsToEditedMeal: tray.editingMealId !== null,
              }}
            />
          ) : null}
        </ScrollView>
      </SafeAreaView>

      <PortionSheet
        food={editing ? asFood(editing) : null}
        // A recognised item has no database food, so no named portions to fetch.
        fetchPortions={false}
        initial={editing ? { amount: editing.amount, portionLabel: editing.portionLabel, key: editing.key } : null}
        onClose={() => setEditing(null)}
        onDone={(edited) => {
          // Property reads live in keepOrigin, outside the component, as in the tray screen (React Compiler).
          if (editing) {
            const next = keepOrigin(edited, editing);
            setItems((current) => current.map((item) => (item.key === next.key ? next : item)));
          }
          setEditing(null);
        }}
      />
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  safeArea: { flex: 1 },
  content: { padding: Spacing.four, gap: Spacing.three },
  input: { padding: Spacing.three, borderRadius: Spacing.three, fontSize: 16, minHeight: 80, textAlignVertical: 'top' },
  error: { color: '#D92D20' },
});
