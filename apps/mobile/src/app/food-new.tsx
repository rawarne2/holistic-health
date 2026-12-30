import { useMutation, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, ScrollView, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/button';
import { FoodForm, type FoodFormValues } from '@/components/food-form';
import { PortionSheet } from '@/components/portion-sheet';
import { SheetHeader } from '@/components/sheet-header';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { useTray } from '@/ctx/tray';
import { createFoodWithNutrients } from '@/lib/food-nutrients';
import { notKeptText } from '@/lib/nutrient-form';

type Saved = Awaited<ReturnType<typeof createFoodWithNutrients>>;

export default function NewFoodScreen() {
  const queryClient = useQueryClient();
  const { dispatch } = useTray();
  const [created, setCreated] = useState<Saved | null>(null);

  const save = useMutation({
    mutationFn: (values: FoodFormValues) => createFoodWithNutrients({ ...values, source: 'manual' }),
    onSuccess: async (saved) => {
      await queryClient.invalidateQueries({ queryKey: ['foods'] });
      setCreated(saved);
    },
  });

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea} edges={['left', 'right']}>
        <SheetHeader label="Cancel" onClose={() => router.back()} />
        <KeyboardAvoidingView behavior="padding" style={styles.safeArea}>
          <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
            <ThemedText type="subtitle">Create a food</ThemedText>
            <ThemedText themeColor="textSecondary">
              Be specific: the more exact the name and detail, the easier it is to find again.
            </ThemedText>
            <FoodForm
              saveLabel="Save food"
              saving={save.isPending}
              error={save.isError ? save.error.message : null}
              onSave={(values) => save.mutate(values)}
              footer={
                <Button label="Scan a label instead" kind="secondary" onPress={() => router.replace('/label-scan')} />
              }
            />
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
      <PortionSheet
        food={created?.food ?? null}
        note={created ? notKeptText({ photo: true, nutrients: created.nutrientsKept }) : null}
        onClose={() => router.back()}
        onDone={(item) => {
          dispatch({ type: 'add', items: [item] });
          router.back();
        }}
      />
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  safeArea: { flex: 1 },
  content: { padding: Spacing.four, paddingTop: Spacing.two, gap: Spacing.three },
});
