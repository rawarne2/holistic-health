import { targetForDay } from '@hh/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { Pressable, ScrollView, StyleSheet, Switch, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/button';
import { SheetHeader } from '@/components/sheet-header';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Radius, Spacing } from '@/constants/theme';
import { useSession } from '@/ctx/session';
import { useTheme } from '@/hooks/use-theme';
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
        <SheetHeader onClose={() => router.back()} />
        <ScrollView contentContainerStyle={styles.content}>
          <ThemedText type="subtitle" accessibilityRole="header">
            Profile
          </ThemedText>
          <ThemedView type="backgroundElement" style={styles.card}>
            <ThemedText type="small" themeColor="textSecondary">
              Signed in as
            </ThemedText>
            <ThemedText>{session?.user.email ?? 'Unknown email'}</ThemedText>
          </ThemedView>
          <OpenRow
            title="Daily targets"
            value={targetText}
            hint="Opens your daily targets"
            onPress={() => router.push('/targets')}
          />
          <OpenRow
            title="Your foods"
            hint="Opens the foods you added, to change or delete them"
            onPress={() => router.push('/my-foods')}
          />
          <OpenRow
            title="AI features"
            value={consentText}
            hint="Opens what the AI is sent, and lets you turn it on or off"
            onPress={() => router.navigate('/ai-consent')}
          />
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
          <OpenRow
            title="Export my data"
            hint="Opens what you can save as a file. Nothing is made yet."
            onPress={() => router.push('/export-data')}
          />
          <OpenRow
            title="About"
            hint="Opens the version, privacy policy, terms and credits"
            onPress={() => router.push('/about')}
          />
          <Button label="Sign out" kind="destructive" onPress={() => supabase.auth.signOut()} />
        </ScrollView>
      </SafeAreaView>
    </ThemedView>
  );
}

type OpenRowProps = { title: string; value?: string; hint: string; onPress: () => void };

/** A row that opens another screen. The chevron says so, next to rows that only show or switch something. */
function OpenRow({ title, value = '', hint, onPress }: OpenRowProps) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={value ? `${title}, ${value}` : title}
      accessibilityHint={hint}
      onPress={onPress}
      style={({ pressed }) => (pressed ? styles.pressed : null)}>
      <ThemedView type="backgroundElement" style={[styles.card, styles.openRow]}>
        <View style={[styles.row, styles.grow]}>
          <ThemedText>{title}</ThemedText>
          <ThemedText themeColor="textSecondary">{value}</ThemedText>
        </View>
        <SymbolView
          name={{ ios: 'chevron.right', android: 'chevron_right', web: 'chevron_right' }}
          size={14}
          weight="semibold"
          tintColor={theme.textSecondary}
        />
      </ThemedView>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: Spacing.four, gap: Spacing.three },
  card: { padding: Spacing.three, borderRadius: Radius.card, gap: Spacing.half },
  // Wraps, so a large text size puts the value under its name.
  row: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' },
  openRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  pressed: { opacity: 0.5 },
  switchRow: { flexWrap: 'nowrap', alignItems: 'center', gap: Spacing.three },
  grow: { flex: 1 },
});
