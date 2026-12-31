import type { Food } from '@hh/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, type ReactNode } from 'react';
import { Alert, KeyboardAvoidingView, ScrollView, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/button';
import { FoodForm, formFromFood } from '@/components/food-form';
import { SheetHeader } from '@/components/sheet-header';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { labelPhotoUrls, removeLabelPhoto } from '@/lib/foods';
import { deleteFood, foodToEditQuery, updateFood, type FoodToEdit, type FoodValues } from '@/lib/my-foods';

const PHOTO_LEFT = 'Its label photo could not be deleted. It is still stored in your account, where only you can see it.';

type Props = {
  food: Pick<Food, 'id' | 'name'>;
  /** Left without saving. */
  onClose: () => void;
  onSaved: (food: Food) => void;
  onDeleted: () => void;
};

/** Changes or deletes one of your own foods. Fills the sheet it is put in. */
export function FoodEditor({ food, onClose, onSaved, onDeleted }: Props) {
  const queryClient = useQueryClient();
  const toEdit = useQuery(foodToEditQuery(food.id));
  const closed = useRef(false);
  useEffect(() => {
    closed.current = false;
    return () => {
      closed.current = true;
    };
  }, []);

  /** Every place that shows the food. Its meals too when it is deleted: their items lose their tie to it. */
  async function refresh(keys: string[]) {
    // Its portions go at once, so a portion sheet never starts from the serving it had.
    queryClient.removeQueries({ queryKey: ['foods', 'portions', food.id] });
    await Promise.all(keys.map((key) => queryClient.invalidateQueries({ queryKey: [key] })));
  }

  const save = useMutation({
    mutationFn: ({ was, values }: { was: FoodToEdit; values: FoodValues }) => updateFood(was, values),
    onSuccess: () => refresh(['foods']),
  });
  const remove = useMutation({
    mutationFn: deleteFood,
    onSuccess: async ({ photoRemoved }) => {
      await refresh(['foods', 'meals']);
      // Said below, unless the sheet was swiped away while it was deleting.
      if (!photoRemoved && closed.current) Alert.alert('Food deleted', PHOTO_LEFT);
    },
  });
  const removePhoto = useMutation({ mutationFn: removeLabelPhoto });
  const busy = save.isPending || remove.isPending;

  // What closes the sheet is passed to `mutate`, which leaves it out when the sheet was closed in the meantime.
  function confirmDelete(was: FoodToEdit) {
    const photo = was.label_photo_path ? ' Its label photo is deleted too.' : '';
    Alert.alert(
      `Delete ${was.name}?`,
      `Meals you logged keep their calories and macros, but its vitamins and minerals no longer count on past days.${photo} This cannot be undone.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => {
            save.reset();
            remove.mutate(was, { onSuccess: ({ photoRemoved }) => (photoRemoved ? onDeleted() : undefined) });
          },
        },
      ],
    );
  }

  const photoPath = remove.data?.photoRemoved === false ? remove.variables?.label_photo_path : null;
  if (photoPath) {
    return (
      <Frame label="Close" onClose={onDeleted}>
        <ThemedText type="subtitle">Food deleted</ThemedText>
        <ThemedText>{PHOTO_LEFT}</ThemedText>
        <Button
          label={removePhoto.isPending ? 'Deleting…' : 'Try again'}
          disabled={removePhoto.isPending}
          onPress={() => removePhoto.mutate(photoPath, { onSuccess: (removed) => (removed ? onDeleted() : undefined) })}
        />
        {removePhoto.data === false ? <ThemedText themeColor="danger">That did not work either. Check your connection and try again.</ThemedText> : null}
      </Frame>
    );
  }

  return (
    // Not while it saves: the portion sheet would go on with the numbers from before.
    <Frame label="Cancel" onClose={() => (save.isPending ? undefined : onClose())}>
      <ThemedText type="subtitle">Edit food</ThemedText>
      <ThemedText themeColor="textSecondary">
        Meals you already logged keep their calories and macros. Vitamins and minerals on past days follow what you change here.
      </ThemedText>
      {toEdit.data ? (
        <LoadedForm
          food={toEdit.data}
          saving={save.isPending}
          error={save.error?.message ?? remove.error?.message ?? null}
          onSave={(values) => {
            if (busy) return;
            remove.reset();
            save.mutate({ was: toEdit.data, values }, { onSuccess: onSaved });
          }}
          footer={
            <Button
              label={remove.isPending ? 'Deleting…' : 'Delete food'}
              kind="destructive"
              disabled={busy}
              onPress={() => confirmDelete(toEdit.data)}
            />
          }
        />
      ) : toEdit.error ? (
        <>
          <ThemedText themeColor="danger">{toEdit.error.message}</ThemedText>
          <Button label="Try again" kind="secondary" onPress={() => void toEdit.refetch()} />
        </>
      ) : (
        <ThemedText themeColor="textSecondary">Loading…</ThemedText>
      )}
    </Frame>
  );
}

type FormProps = Pick<Parameters<typeof FoodForm>[0], 'saving' | 'error' | 'onSave' | 'footer'>;

function LoadedForm({ food, ...form }: { food: FoodToEdit } & FormProps) {
  const path = food.label_photo_path;
  const photo = useQuery({
    queryKey: ['foods', 'label-urls', [path]],
    queryFn: () => labelPhotoUrls(path ? [path] : []),
    enabled: path !== null,
    staleTime: 50 * 60 * 1000,
  });
  return (
    <FoodForm
      {...formFromFood(food)}
      photoUri={path ? photo.data?.[path] : null}
      // An example in an empty field could be taken for the food's own number.
      showExamples={false}
      scanned={false}
      saveLabel="Save changes"
      {...form}
    />
  );
}

function Frame({ label, onClose, children }: { label: string; onClose: () => void; children: ReactNode }) {
  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.container} edges={['left', 'right']}>
        <SheetHeader label={label} onClose={onClose} />
        <KeyboardAvoidingView behavior="padding" style={styles.container}>
          <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
            {children}
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: Spacing.four, paddingTop: Spacing.two, gap: Spacing.three },
});
