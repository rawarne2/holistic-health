import type { CaptureImage, Food, LabelDraft } from '@hh/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, ScrollView, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/button';
import { ButtonRow } from '@/components/button-row';
import { FoodForm, fieldsToCheck, formTextFromLabel, type FoodFormValues } from '@/components/food-form';
import { PortionSheet } from '@/components/portion-sheet';
import { SheetHeader } from '@/components/sheet-header';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { useTray } from '@/ctx/tray';
import { ApiRequestError, postLabel } from '@/lib/api';
import { createFoodWithNutrients } from '@/lib/food-nutrients';
import { saveLabelPhoto } from '@/lib/foods';
import { prepareImage } from '@/lib/image';
import { notKeptText } from '@/lib/nutrient-form';

type Photo = { uri: string; image: CaptureImage };

async function pickPhoto(source: 'camera' | 'library'): Promise<Photo | null> {
  if (source === 'camera') {
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) throw new Error('Camera access is off. Turn it on in Settings to take photos.');
  }
  const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 1 };
  const result =
    source === 'camera' ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
  if (result.canceled || result.assets.length === 0) return null;
  const asset = result.assets[0];
  return { uri: asset.uri, image: await prepareImage(asset) };
}

/** Photograph a nutrition label, check what was read, name it, and save it to My foods. */
export default function LabelScanScreen() {
  const queryClient = useQueryClient();
  const { dispatch } = useTray();
  // `replace`: the tray item the new food replaces, when you came to scan an estimate's package.
  const { barcode, replace } = useLocalSearchParams<{ barcode?: string; replace?: string }>();
  const [label, setLabel] = useState<Photo | null>(null);
  const [front, setFront] = useState<Photo | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);
  // null: still choosing photos. A draft: reviewing what was read. 'manual': typing it in by hand.
  const [review, setReview] = useState<LabelDraft | 'manual' | null>(null);
  const [created, setCreated] = useState<Food | null>(null);
  // What could not be saved with the food, said on the sheet that opens next.
  const [note, setNote] = useState<string | null>(null);

  async function choose(which: 'label' | 'front', source: 'camera' | 'library') {
    setPhotoError(null);
    try {
      const photo = await pickPhoto(source);
      if (photo) (which === 'label' ? setLabel : setFront)(photo);
    } catch (error) {
      setPhotoError(error instanceof Error ? error.message : 'Could not use that photo.');
    }
  }

  const read = useMutation({
    mutationFn: () => postLabel({ label: label!.image, ...(front ? { front: front.image } : {}) }),
    onSuccess: (draft) => setReview(draft),
  });

  const save = useMutation({
    mutationFn: async (values: FoodFormValues) => {
      const { food, nutrientsKept } = await createFoodWithNutrients({ ...values, source: 'label', barcode: barcode ?? null });
      let kept = true;
      if (label) {
        try {
          await saveLabelPhoto(food.id, label.image.data);
        } catch {
          kept = false; // the food is saved either way; only the photo is missing
        }
      }
      return { food, note: notKeptText({ photo: kept, nutrients: nutrientsKept }) };
    },
    onSuccess: async ({ food, note: notKept }) => {
      setNote(notKept);
      await queryClient.invalidateQueries({ queryKey: ['foods'] });
      setCreated(food);
    },
  });

  const notALabel = read.error instanceof ApiRequestError && read.error.reason === 'not_a_label';

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea} edges={['left', 'right']}>
        <SheetHeader
          label={review ? 'Back to photos' : 'Cancel'}
          onClose={() => (review ? setReview(null) : router.back())}
        />
        <KeyboardAvoidingView behavior="padding" style={styles.safeArea}>
          <ScrollView
            contentInsetAdjustmentBehavior="automatic"
            contentContainerStyle={styles.content}
            keyboardShouldPersistTaps="handled">

            {review === null ? (
              <>
                <ThemedText type="subtitle">Scan a label</ThemedText>
                {barcode ? (
                  <ThemedText themeColor="textSecondary">
                    Barcode {barcode} wasn't found. Scan its label and the barcode is saved with the food, so the next scan finds it.
                  </ThemedText>
                ) : null}
                <ThemedText themeColor="textSecondary">
                  Photograph the Nutrition Facts panel so it fills the frame. You will check every number before it is saved.
                </ThemedText>

                <PhotoSlot
                  title="Nutrition label"
                  photo={label}
                  onCamera={() => choose('label', 'camera')}
                  onLibrary={() => choose('label', 'library')}
                />
                <PhotoSlot
                  title="Front of the package (optional, helps name it)"
                  photo={front}
                  onCamera={() => choose('front', 'camera')}
                  onLibrary={() => choose('front', 'library')}
                  onRemove={front ? () => setFront(null) : undefined}
                />

                {photoError ? <ThemedText themeColor="danger">{photoError}</ThemedText> : null}
                {read.isPending ? <ThemedText themeColor="textSecondary">Reading the label…</ThemedText> : null}
                {read.isError ? (
                  <ThemedText themeColor="danger">
                    {notALabel
                      ? "That doesn't look like a nutrition label. Try again with the Nutrition Facts panel filling the frame."
                      : read.error.message}
                  </ThemedText>
                ) : null}

                <Button
                  label={read.isPending ? 'Reading…' : read.isError ? 'Try again' : 'Read label'}
                  disabled={!label || read.isPending}
                  onPress={() => read.mutate()}
                />
                <Button label="Enter it by hand" kind="secondary" disabled={read.isPending} onPress={() => setReview('manual')} />
              </>
            ) : (
              <>
                <ThemedText type="subtitle">Check and name it</ThemedText>
                <ThemedText themeColor="textSecondary">
                  {review === 'manual'
                    ? 'Copy the numbers from the label for one serving.'
                    : 'Compare each number with the photo and fix anything that is wrong. Fields marked in orange could not be read.'}
                </ThemedText>
                <FoodForm
                  key={review === 'manual' ? 'manual' : 'read'}
                  initial={review === 'manual' ? undefined : formTextFromLabel(review)}
                  needsCheck={review === 'manual' ? [] : fieldsToCheck(review)}
                  photoUri={label?.uri ?? null}
                  showExamples={review === 'manual'}
                  soldState={review === 'manual' ? null : review.sold_state}
                  micronutrients={review === 'manual' ? undefined : review.micronutrients}
                  saveLabel="Save to My foods"
                  saving={save.isPending}
                  error={save.isError ? save.error.message : null}
                  onSave={(values) => save.mutate(values)}
                />
              </>
            )}
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
      <PortionSheet
        food={created}
        note={note}
        onClose={() => router.back()}
        onDone={(item) => {
          dispatch(replace ? { type: 'replace', key: replace, item } : { type: 'add', items: [item] });
          router.back();
        }}
      />
    </ThemedView>
  );
}

type PhotoSlotProps = {
  title: string;
  photo: Photo | null;
  onCamera: () => void;
  onLibrary: () => void;
  onRemove?: () => void;
};

function PhotoSlot({ title, photo, onCamera, onLibrary, onRemove }: PhotoSlotProps) {
  return (
    <ThemedView type="backgroundElement" style={styles.slot}>
      <ThemedText type="smallBold">{title}</ThemedText>
      {photo ? <Image source={{ uri: photo.uri }} style={styles.thumbnail} contentFit="contain" accessibilityLabel={title} /> : null}
      <ButtonRow>
        <Button label={photo ? 'Retake' : 'Take photo'} onPress={onCamera} />
        <Button label="Choose photo" kind="secondary" onPress={onLibrary} />
      </ButtonRow>
      {onRemove ? (
        <Button label="Remove photo" icon="trash" kind="destructive" onPress={onRemove} />
      ) : null}
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  safeArea: { flex: 1 },
  content: { padding: Spacing.four, paddingTop: Spacing.two, gap: Spacing.three },
  slot: { padding: Spacing.three, borderRadius: Spacing.three, gap: Spacing.two },
  thumbnail: { width: '100%', height: 200, borderRadius: Spacing.two },
});
