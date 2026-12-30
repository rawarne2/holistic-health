import { targetForDay } from '@hh/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Switch, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/button';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Radius, Spacing } from '@/constants/theme';
import { useSession } from '@/ctx/session';
import { aiConsentQuery } from '@/lib/ai-consent';
import { checkInsOnQuery, saveCheckInsOn } from '@/lib/check-ins';
import { dayKey } from '@/lib/day';
import { supabase } from '@/lib/supabase';
import { grouped } from '@/lib/target-text';
import { targetsQuery } from '@/lib/targets';

export default function ProfileScreen() {
  const { session } = useSession();
  const targets = useQuery(targetsQuery);
  const target = targets.data && targetForDay(targets.data, dayKey(new Date()));
  // Nothing until the targets load, or if they cannot: "Not set" would be a guess.
  const targetText = target ? `${grouped(target.kcal)} kcal` : targets.data ? 'Not set' : '';
  const consent = useQuery(aiConsentQuery);
  const queryClient = useQueryClient();
  const checkIns = useQuery(checkInsOnQuery);
  const switchCheckIns = useMutation({
    mutationFn: saveCheckInsOn,
    onSuccess: (on) => queryClient.setQueryData(checkInsOnQuery.queryKey, on),
  });
  const consentText = consent.data === undefined ? '' : consent.data ? 'On' : 'Off';

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.container}>
        <ScrollView contentContainerStyle={styles.content}>
        <ThemedText type="subtitle">Profile</ThemedText>
        <ThemedView type="backgroundElement" style={styles.card}>
          <ThemedText type="small" themeColor="textSecondary">
            Signed in as
          </ThemedText>
          <ThemedText>{session?.user.email ?? 'Unknown email'}</ThemedText>
        </ThemedView>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={targetText ? `Daily targets, ${targetText}` : 'Daily targets'}
          accessibilityHint="Opens your daily targets"
          onPress={() => router.push('/targets')}>
          <ThemedView type="backgroundElement" style={[styles.card, styles.row]}>
            <ThemedText>Daily targets</ThemedText>
            <ThemedText themeColor="textSecondary">{targetText}</ThemedText>
          </ThemedView>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={consentText ? `AI features, ${consentText}` : 'AI features'}
          accessibilityHint="Opens what the AI is sent, and lets you turn it on or off"
          onPress={() => router.navigate('/ai-consent')}>
          <ThemedView type="backgroundElement" style={[styles.card, styles.row]}>
            <ThemedText>AI features</ThemedText>
            <ThemedText themeColor="textSecondary">{consentText}</ThemedText>
          </ThemedView>
        </Pressable>
        {checkIns.data !== undefined ? (
          <ThemedView type="backgroundElement" style={[styles.card, styles.row, styles.switchRow]}>
            <View style={styles.grow}>
              <ThemedText>Check-ins</ThemedText>
              <ThemedText type="small" themeColor="textSecondary">
                A short question on Today about what may be missing from your log. Once a day at most.
              </ThemedText>
            </View>
            <Switch
              accessibilityLabel="Check-ins"
              // Shows the choice at once while it saves, and goes back if it could not be saved.
              value={switchCheckIns.isPending ? switchCheckIns.variables : checkIns.data}
              disabled={switchCheckIns.isPending}
              onValueChange={(on) => switchCheckIns.mutate(on)}
            />
          </ThemedView>
        ) : null}
        {switchCheckIns.error ? <ThemedText themeColor="danger">{switchCheckIns.error.message}</ThemedText> : null}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="About"
          accessibilityHint="Opens the version, privacy policy, terms and credits"
          onPress={() => router.push('/about')}>
          <ThemedView type="backgroundElement" style={styles.card}>
            <ThemedText>About</ThemedText>
          </ThemedView>
        </Pressable>
        <Button label="Sign out" kind="destructive" onPress={() => supabase.auth.signOut()} />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Delete account"
          accessibilityHint="Opens what is deleted. Nothing is deleted yet."
          onPress={() => router.push('/delete-account')}>
          <ThemedView type="backgroundElement" style={styles.card}>
            <ThemedText themeColor="danger">Delete account</ThemedText>
          </ThemedView>
        </Pressable>
        </ScrollView>
      </SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: Spacing.four, gap: Spacing.three },
  card: { padding: Spacing.three, borderRadius: Radius.card, gap: Spacing.half },
  // Wraps, so a large text size puts the value under its name.
  row: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' },
  switchRow: { flexWrap: 'nowrap', alignItems: 'center', gap: Spacing.three },
  grow: { flex: 1 },
});
