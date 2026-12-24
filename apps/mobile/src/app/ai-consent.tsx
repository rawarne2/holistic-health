import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useRef } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/button';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Radius, Spacing } from '@/constants/theme';
import { AI_CONSENT_TEXT, aiConsentQuery, saveAiConsent } from '@/lib/ai-consent';

/** Asked before any AI feature is used, and opened from Profile to turn AI features on or off. */
export default function AiConsentScreen() {
  const queryClient = useQueryClient();
  const consent = useQuery(aiConsentQuery);

  // Set synchronously on tap, so a quick double tap saves (and closes) once.
  const saving = useRef(false);
  const save = useMutation({
    mutationFn: saveAiConsent,
    onSuccess: async (saved) => {
      // A read still under way would bring the old answer back.
      await queryClient.cancelQueries({ queryKey: aiConsentQuery.queryKey });
      queryClient.setQueryData(aiConsentQuery.queryKey, saved);
    },
    onError: () => {
      saving.current = false;
    },
  });

  function saveNow(allow: boolean) {
    if (saving.current) return;
    saving.current = true;
    save.mutate(allow, { onSuccess: () => router.back() });
  }

  const loaded = consent.data !== undefined;
  const on = Boolean(consent.data);

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.container}>
        <View style={styles.header}>
          <Pressable accessibilityRole="button" onPress={() => router.back()}>
            <ThemedText type="linkPrimary">Close</ThemedText>
          </Pressable>
        </View>
        <ScrollView contentContainerStyle={styles.content}>
          <ThemedText type="subtitle">AI features</ThemedText>
          <ThemedText themeColor="textSecondary">
            {on ? 'AI features are on. This is what is sent, and where.' : 'Before you use them, this is what is sent, and where.'}
          </ThemedText>
          <ThemedView type="backgroundElement" style={styles.card}>
            <ThemedText type="heading">Reading photos and text</ThemedText>
            <ThemedText>{AI_CONSENT_TEXT.captures}</ThemedText>
          </ThemedView>
          <ThemedView type="backgroundElement" style={styles.card}>
            <ThemedText type="heading">Coach</ThemedText>
            <ThemedText>{AI_CONSENT_TEXT.coach}</ThemedText>
          </ThemedView>
          <ThemedText>{AI_CONSENT_TEXT.limits}</ThemedText>

          {save.error ? <ThemedText themeColor="danger">{save.error.message}</ThemedText> : null}
          {!loaded && consent.isError ? (
            <>
              <ThemedText themeColor="danger">{consent.error.message}</ThemedText>
              <Button label="Try again" kind="secondary" onPress={() => void consent.refetch()} />
            </>
          ) : !loaded ? (
            <ThemedText themeColor="textSecondary">Loading…</ThemedText>
          ) : on ? (
            <Button label="Turn off" kind="destructive" disabled={save.isPending} onPress={() => saveNow(false)} />
          ) : (
            <>
              <Button label="Allow" disabled={save.isPending} onPress={() => saveNow(true)} />
              <Button label="Not now" kind="secondary" disabled={save.isPending} onPress={() => router.back()} />
            </>
          )}
        </ScrollView>
      </SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { flexDirection: 'row', paddingHorizontal: Spacing.four, paddingTop: Spacing.three },
  content: { padding: Spacing.four, gap: Spacing.three },
  card: { padding: Spacing.three, borderRadius: Radius.card, gap: Spacing.one },
});
