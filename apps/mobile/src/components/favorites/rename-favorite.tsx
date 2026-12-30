import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Modal, ScrollView, StyleSheet, TextInput } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/button';
import { SheetHeader } from '@/components/sheet-header';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { FAVORITE_NAME_MAX, favoritesQuery, renameFavorite, type FavoriteMeal } from '@/lib/favorites';

type Props = {
  meal: FavoriteMeal;
  /** What it is called without a name, such as "Breakfast". */
  mealType: string;
  onClose: () => void;
};

/** A sheet to name a favorite meal. */
export function RenameFavorite({ visible, ...props }: Props & { visible: boolean }) {
  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={props.onClose}>
      {visible ? <RenameForm {...props} /> : null}
    </Modal>
  );
}

function RenameForm({ meal, mealType, onClose }: Props) {
  const theme = useTheme();
  const queryClient = useQueryClient();
  const [name, setName] = useState(meal.name ?? '');
  const save = useMutation({
    mutationFn: () => renameFavorite(meal.id, name),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: favoritesQuery.queryKey });
      onClose();
    },
  });
  const submit = () => {
    if (!save.isPending) save.mutate();
  };

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.container} edges={['left', 'right']}>
        <SheetHeader label="Cancel" onClose={onClose} />
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
          <ThemedText type="subtitle">Name this meal</ThemedText>
          <TextInput
            style={[styles.input, { color: theme.text, backgroundColor: theme.backgroundElement }]}
            value={name}
            onChangeText={setName}
            onSubmitEditing={submit}
            placeholder={mealType}
            placeholderTextColor={theme.textSecondary}
            maxLength={FAVORITE_NAME_MAX}
            returnKeyType="done"
            clearButtonMode="while-editing"
            autoFocus
            accessibilityLabel="Name of this meal"
          />
          <ThemedText type="small" themeColor="textSecondary">
            Leave it empty to call it {mealType}.
          </ThemedText>
          {save.isError ? <ThemedText themeColor="danger">{save.error.message}</ThemedText> : null}
          <Button label={save.isPending ? 'Saving…' : 'Save'} disabled={save.isPending} onPress={submit} />
        </ScrollView>
      </SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: Spacing.four, paddingTop: Spacing.two, gap: Spacing.three },
  input: { padding: Spacing.three, borderRadius: Radius.control, fontSize: 16 },
});
