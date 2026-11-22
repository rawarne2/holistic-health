import { trayItemsFromDraft } from '@hh/shared';
import { useMutation } from '@tanstack/react-query';
import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, TextInput } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/button';
import { DraftView } from '@/components/draft-view';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { newTrayKey, useTray } from '@/ctx/tray';
import { useTheme } from '@/hooks/use-theme';
import { postCapture } from '@/lib/api';
import { prepareImage } from '@/lib/image';

export default function CaptureScreen() {
  const theme = useTheme();
  const [text, setText] = useState('');
  const [photoError, setPhotoError] = useState<string | null>(null);
  const capture = useMutation({ mutationFn: postCapture });
  const { tray, dispatch } = useTray();
  const note = text.trim();
  const recognisedMeal = capture.data?.kind === 'meal' ? capture.data.meal : null;
  // Matching recognised items to database foods comes later; for now they go in as estimates.
  const canAddMeal = recognisedMeal !== null && trayItemsFromDraft(recognisedMeal, () => '').length > 0;

  function addMealToTray() {
    if (!recognisedMeal) return;
    const items = trayItemsFromDraft(recognisedMeal, newTrayKey);
    if (items.length === 0) return;
    // While editing a logged meal, these join it, like any other food you add.
    dispatch({ type: 'add', items });
    router.replace('/tray');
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
      capture.mutate(note ? { image, text: note } : { image });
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
          <ThemedText type="subtitle">Photo of meal</ThemedText>
          <ThemedText themeColor="textSecondary">
            Photograph a meal or a gym machine, or type what you ate or did.
          </ThemedText>

          <TextInput
            style={[styles.input, { color: theme.text, backgroundColor: theme.backgroundElement }]}
            value={text}
            onChangeText={setText}
            placeholder="e.g. two eggs and toast, or 3 sets of 10 squats at 135"
            placeholderTextColor={theme.textSecondary}
            multiline
          />
          <ThemedText type="small" themeColor="textSecondary">
            Tip: tap the mic on your keyboard to say it instead of typing.
          </ThemedText>

          <Button label="Log from text" disabled={note === '' || capture.isPending} onPress={() => capture.mutate({ text: note })} />
          <Button label="Take a photo" disabled={capture.isPending} onPress={() => captureFrom('camera')} />
          <Button label="Choose a photo" disabled={capture.isPending} onPress={() => captureFrom('library')} />

          {capture.isPending ? <ThemedText themeColor="textSecondary">Reading your capture…</ThemedText> : null}
          {photoError ? <ThemedText style={styles.error}>{photoError}</ThemedText> : null}
          {capture.isError ? <ThemedText style={styles.error}>{capture.error.message}</ThemedText> : null}
          {capture.data ? (
            <DraftView
              draft={capture.data}
              onAddMeal={recognisedMeal ? addMealToTray : undefined}
              canAddMeal={canAddMeal}
              addsToEditedMeal={tray.editingMealId !== null}
            />
          ) : null}
        </ScrollView>
      </SafeAreaView>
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
