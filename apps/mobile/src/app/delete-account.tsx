import { router, Stack } from 'expo-router';
import { useState } from 'react';
import { Alert, ScrollView, StyleSheet, TextInput } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/button';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Radius, Spacing } from '@/constants/theme';
import { useSession } from '@/ctx/session';
import { useTheme } from '@/hooks/use-theme';
import { deleteAccount } from '@/lib/delete-account';
import { DELETE_WORD, isDeleteWord, PhotosDeletedError } from '@/lib/delete-account-logic';

const DELETED = [
  'Meals, and the foods you added',
  'Workouts, and the exercises you added',
  'Your weekly plan and daily targets',
  'Your body weights',
  'The chat with the coach, and your answers to check-ins',
  'Photos of nutrition labels',
  'Your email and sign-in',
];

/** Deletes the account for good. It takes the typed word and then a yes, and keeping the account is the easy choice. */
export default function DeleteAccountScreen() {
  const theme = useTheme();
  const { session } = useSession();
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function deleteNow() {
    setBusy(true);
    setError(null);
    try {
      await deleteAccount();
      // By now signing out has closed this screen, so the news comes as an alert.
      Alert.alert('Your account is deleted', 'Everything in it is gone, and you are signed out.');
    } catch (reason) {
      const gone = reason instanceof PhotosDeletedError ? ', but label photos may be' : '';
      setError(
        `Your account may not be deleted yet${gone}. Check your connection and try again. (${reason instanceof Error ? reason.message : 'Unknown error'})`,
      );
      setBusy(false);
    }
  }

  function confirm() {
    Alert.alert('Delete your account?', 'Everything in it is deleted now. This cannot be undone.', [
      { text: 'Keep my account', style: 'cancel' },
      { text: 'Delete account', style: 'destructive', onPress: () => void deleteNow() },
    ]);
  }

  return (
    <ThemedView style={styles.container}>
      {/* Swiping the screen away would hide whether it worked. */}
      <Stack.Screen options={{ gestureEnabled: !busy }} />
      <SafeAreaView style={styles.container}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
          <ThemedText type="subtitle" accessibilityRole="header">
            Delete account
          </ThemedText>
          <ThemedText>
            This deletes {session?.user.email ?? 'your account'} and everything in it. It cannot be undone, and we cannot bring anything back.
          </ThemedText>
          <ThemedView type="backgroundElement" style={styles.card}>
            <ThemedText type="heading" accessibilityRole="header">
              What is deleted
            </ThemedText>
            {DELETED.map((what) => (
              <ThemedText key={what}>{what}</ThemedText>
            ))}
          </ThemedView>
          <Button label="Keep my account" disabled={busy} onPress={() => router.back()} />

          <ThemedText>To delete it, type {DELETE_WORD} here.</ThemedText>
          <TextInput
            style={[styles.input, { color: theme.text, backgroundColor: theme.backgroundElement }]}
            value={typed}
            onChangeText={setTyped}
            editable={!busy}
            autoCapitalize="characters"
            autoCorrect={false}
            autoComplete="off"
            returnKeyType="done"
            accessibilityLabel={`Type ${DELETE_WORD} to delete your account`}
          />
          {error ? (
            <ThemedText themeColor="danger" accessibilityLiveRegion="polite">
              {error}
            </ThemedText>
          ) : null}
          <Button
            label={busy ? 'Deleting…' : 'Delete account'}
            kind="destructive"
            disabled={busy || !isDeleteWord(typed)}
            onPress={confirm}
          />
        </ScrollView>
      </SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: Spacing.four, gap: Spacing.three },
  card: { padding: Spacing.three, borderRadius: Radius.card, gap: Spacing.two },
  input: { padding: Spacing.three, borderRadius: Radius.control, fontSize: 17 },
});
