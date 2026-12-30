import { isActive, sessionFromCapture, trayItemsFromCapture } from '@hh/shared';
import { useMutation } from '@tanstack/react-query';
import * as ImagePicker from 'expo-image-picker';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Keyboard, ScrollView, StyleSheet, TextInput, type ScrollViewInstance } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/button';
import { DraftView } from '@/components/draft-view';
import { SheetHeader } from '@/components/sheet-header';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { newTrayKey, useTray } from '@/ctx/tray';
import { newWorkoutKey, useWorkout } from '@/ctx/workout';
import { useLargeText } from '@/hooks/use-large-text';
import { useTheme } from '@/hooks/use-theme';
import { postCapture } from '@/lib/api';
import { prepareImage } from '@/lib/image';

export default function CaptureScreen() {
  const theme = useTheme();
  // "text" to type or dictate what you ate; anything else is a photo of a meal.
  const { mode } = useLocalSearchParams<{ mode?: string }>();
  const textMode = mode === 'text';
  const [text, setText] = useState('');
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [nothingFound, setNothingFound] = useState(false);
  const { dispatch } = useTray();
  const { workout, dispatch: workoutDispatch } = useWorkout();
  // Set when the screen closes (Close, swipe down, Search instead): a capture that finishes
  // after you left, even during the closing animation, must not fill the tray or open it over
  // another screen.
  const abandoned = useRef(false);
  // Set from the tap that starts a capture until it settles, so a quick second tap (before the
  // buttons re-render as disabled) cannot send a second request.
  const sending = useRef(false);
  // Guards the Add-to-workout button from a double tap before the screen leaves.
  const addingToWorkout = useRef(false);
  useEffect(() => {
    // Reset on mount too, for development's Strict Mode, which unmounts and remounts once.
    abandoned.current = false;
    return () => {
      abandoned.current = true;
    };
  }, []);
  const note = text.trim();

  // At large text the title alone fills the space above the keyboard: scroll it away, so the field
  // and Find foods are in sight.
  const largeText = useLargeText();
  const scroll = useRef<ScrollViewInstance>(null);
  const fieldTop = useRef(0);
  useEffect(() => {
    if (!largeText || !textMode) return;
    const subscription = Keyboard.addListener('keyboardDidShow', () => scroll.current?.scrollTo({ y: fieldTop.current }));
    return () => subscription.remove();
  }, [largeText, textMode]);

  const capture = useMutation({
    mutationFn: postCapture,
    onMutate: () => setNothingFound(false),
    onSuccess: (response) => {
      if (abandoned.current || response.draft.kind !== 'meal') return;
      const items = trayItemsFromCapture(response, newTrayKey);
      if (items.length === 0) {
        setNothingFound(true);
        return;
      }
      // While the tray is editing a logged meal, these join it, like any other food you add.
      dispatch({ type: 'add', items });
      router.replace('/tray');
    },
    onSettled: () => {
      sending.current = false;
    },
  });

  function findFoods() {
    if (sending.current) return;
    sending.current = true;
    // Put the keyboard away so the progress message and any error are in view.
    Keyboard.dismiss();
    capture.mutate({ text: note });
  }

  // The capture turned out to be a workout: start one if none is running, add these exercises, and open it.
  function addToWorkout() {
    const response = capture.data;
    if (!response || response.draft.kind !== 'workout' || !response.draft.workout) return;
    if (addingToWorkout.current) return;
    const items = sessionFromCapture(response.draft.workout, response.exercise_matches, response.capture_id, newWorkoutKey, new Date());
    if (items.length === 0) return;
    addingToWorkout.current = true;
    abandoned.current = true;
    // Nothing ready or running: start one. A planned workout takes the exercises, and their logged sets begin it.
    if (!isActive(workout)) {
      workoutDispatch({ type: 'start', now: new Date().toISOString() });
    }
    workoutDispatch({ type: 'addFromCapture', items });
    router.replace('/workout');
  }

  function close() {
    abandoned.current = true;
    router.back();
  }

  async function captureFrom(source: 'camera' | 'library') {
    // Also keeps a second tap from opening a second picker.
    if (sending.current) return;
    sending.current = true;
    let sent = false;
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
      if (result.canceled || result.assets.length === 0) return;
      const image = await prepareImage(result.assets[0]);
      capture.mutate({ image });
      sent = true;
    } catch (error) {
      setPhotoError(error instanceof Error ? error.message : 'Could not use that photo.');
    } finally {
      // A capture that was sent clears this when it settles; anything else (no permission,
      // cancelled, a photo that could not be used) clears it now.
      if (!sent) sending.current = false;
    }
  }

  const busy = capture.isPending;

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea} edges={['left', 'right']}>
        <SheetHeader onClose={close} />
        <ScrollView
          ref={scroll}
          contentInsetAdjustmentBehavior="automatic"
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          automaticallyAdjustKeyboardInsets>
          {textMode ? (
            <>
              <ThemedText type="subtitle">Describe what you ate</ThemedText>
              <TextInput
                style={[styles.input, { color: theme.text, backgroundColor: theme.backgroundElement }]}
                onLayout={(event) => {
                  fieldTop.current = event.nativeEvent.layout.y - Spacing.two;
                }}
                value={text}
                onChangeText={setText}
                placeholder="e.g. two eggs and toast"
                placeholderTextColor={theme.textSecondary}
                accessibilityLabel="What you ate"
                autoFocus
                multiline
              />
              {/* Right under the field, so large text does not push it behind the keyboard. */}
              <Button label="Find foods" disabled={note === '' || busy} onPress={findFoods} />
              <ThemedText type="small" themeColor="textSecondary">
                Tip: tap the mic on your keyboard to say it instead of typing.
              </ThemedText>
            </>
          ) : (
            <>
              <ThemedText type="subtitle">Photo of meal</ThemedText>
              <ThemedText themeColor="textSecondary">Photograph a meal or a gym machine.</ThemedText>
              <Button label="Take a photo" icon="camera" disabled={busy} onPress={() => captureFrom('camera')} />
              <Button
                label="Choose a photo"
                icon="photo.on.rectangle"
                kind="secondary"
                disabled={busy}
                onPress={() => captureFrom('library')}
              />
            </>
          )}

          {busy ? (
            <>
              <ThemedText themeColor="textSecondary">Finding your foods… this can take up to half a minute.</ThemedText>
              <Button label="Search instead" kind="secondary" onPress={close} />
            </>
          ) : null}
          {photoError ? <ThemedText themeColor="danger">{photoError}</ThemedText> : null}
          {capture.isError ? (
            <>
              <ThemedText themeColor="danger">{capture.error.message}</ThemedText>
              <Button label="Search instead" kind="secondary" onPress={close} />
            </>
          ) : null}
          {nothingFound ? (
            <ThemedText>None of the food found can be logged. Try another photo or type what you ate.</ThemedText>
          ) : null}
          {capture.data &&
          capture.data.draft.kind === 'workout' &&
          capture.data.draft.workout &&
          capture.data.draft.workout.exercises.length > 0 ? (
            <ThemedView type="backgroundElement" style={styles.workoutCard}>
              <ThemedText type="smallBold">This is a workout</ThemedText>
              {capture.data.draft.workout.exercises.map((exercise, index) => (
                <ThemedText key={`${exercise.name}-${index}`}>
                  {exercise.name}
                  {exercise.sets.length > 0
                    ? `: ${exercise.sets
                        .map((set) => `${set.reps ?? '?'} reps${set.weight === null ? '' : ` at ${set.weight} ${set.weight_unit}`}`)
                        .join(', ')}`
                    : ' (no sets yet)'}
                </ThemedText>
              ))}
              <Button label="Add to workout" onPress={addToWorkout} />
            </ThemedView>
          ) : capture.data && capture.data.draft.kind !== 'meal' ? (
            <DraftView draft={capture.data.draft} />
          ) : null}
        </ScrollView>
      </SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  safeArea: { flex: 1 },
  content: { padding: Spacing.four, paddingTop: Spacing.two, gap: Spacing.three },
  input: { padding: Spacing.three, borderRadius: Spacing.three, fontSize: 16, minHeight: 80, textAlignVertical: 'top' },
  workoutCard: { padding: Spacing.three, borderRadius: Spacing.three, gap: Spacing.two },
});
