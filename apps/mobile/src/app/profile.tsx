import { targetForDay } from '@hh/shared';
import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { Pressable, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/button';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Radius, Spacing } from '@/constants/theme';
import { useSession } from '@/ctx/session';
import { aiConsentQuery } from '@/lib/ai-consent';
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
  const consentText = consent.data === undefined ? '' : consent.data ? 'On' : 'Off';

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.content}>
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
        <Button label="Sign out" kind="destructive" onPress={() => supabase.auth.signOut()} />
      </SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { flex: 1, padding: Spacing.four, gap: Spacing.three },
  card: { padding: Spacing.three, borderRadius: Radius.card, gap: Spacing.half },
  row: { flexDirection: 'row', justifyContent: 'space-between' },
});
