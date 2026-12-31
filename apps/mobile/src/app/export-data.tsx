import { useMutation } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useEffect, useRef } from 'react';
import { ScrollView, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/button';
import { SheetHeader } from '@/components/sheet-header';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Radius, Spacing } from '@/constants/theme';
import { makeExport, removeExports, shareExport } from '@/lib/export-file';
import type { ExportKind } from '@/lib/export-logic';

const IN_THE_FILE = [
  'Your email and settings',
  'Meals, favorites, and the foods you added',
  'Workouts, runs, and the exercises you added',
  'Body weights, daily targets and your weekly plan',
  'The chat with the coach, and your check-ins',
  'What you asked the AI to read, and what it answered',
];

const SPREADSHEETS: { kind: ExportKind; label: string }[] = [
  { kind: 'food', label: 'Food' },
  { kind: 'workouts', label: 'Workouts' },
  { kind: 'runs', label: 'Runs' },
  { kind: 'body-weight', label: 'Body weight' },
];

/** Makes a file of your data and opens the share sheet. The file is gone from the app once you leave. */
export default function ExportDataScreen() {
  // Also when it opens, in case the app was closed on this screen last time.
  const open = useRef(true);
  useEffect(() => {
    open.current = true;
    removeExports();
    return () => {
      open.current = false;
      removeExports();
    };
  }, []);

  const share = useMutation({
    mutationFn: async (kind: ExportKind) => {
      const uri = await makeExport(kind);
      // Left while the file was being made: nobody is here to share it.
      if (!open.current) return removeExports();
      await shareExport(uri);
    },
  });
  const making = share.isPending ? share.variables : null;

  const button = (kind: ExportKind, label: string, primary = false) => (
    <Button
      key={kind}
      label={making === kind ? 'Making the file…' : label}
      accessibilityLabel={making === kind ? 'Making the file' : primary ? label : `${label} spreadsheet`}
      kind={primary ? 'primary' : 'secondary'}
      disabled={share.isPending}
      onPress={() => share.mutate(kind)}
    />
  );

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.container}>
        <SheetHeader onClose={() => router.back()} />
        <ScrollView contentContainerStyle={styles.content}>
          <ThemedText type="subtitle">Export my data</ThemedText>
          <ThemedText>
            This makes a file with everything in your account. You choose where it goes, such as the Files app or a message to yourself.
          </ThemedText>
          <ThemedView type="backgroundElement" style={styles.card}>
            <ThemedText type="heading">What is in it</ThemedText>
            {IN_THE_FILE.map((what) => (
              <ThemedText key={what}>{what}</ThemedText>
            ))}
            <ThemedText type="small" themeColor="textSecondary">
              Not in it: pictures of nutrition labels, your password, the times of your latest barcode lookups, and a meal or workout you have not saved yet.
            </ThemedText>
          </ThemedView>
          <ThemedText>
            The file is private: it holds health details and your chat, and anyone you send it to can read it. The app removes its own copy when you
            leave this screen.
          </ThemedText>
          {share.error ? (
            <ThemedText themeColor="danger" accessibilityLiveRegion="polite">
              Could not make or share the file. Check your connection and try again. ({share.error.message})
            </ThemedText>
          ) : null}
          {button('everything', 'Export everything', true)}

          <ThemedText type="heading">Spreadsheets</ThemedText>
          <ThemedText>For Numbers or Excel, one part at a time.</ThemedText>
          {SPREADSHEETS.map(({ kind, label }) => button(kind, label))}
        </ScrollView>
      </SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: Spacing.four, gap: Spacing.three },
  card: { padding: Spacing.three, borderRadius: Radius.card, gap: Spacing.two },
});
