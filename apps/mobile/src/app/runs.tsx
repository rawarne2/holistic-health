import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/button';
import { LoadError } from '@/components/load-error';
import { RunList } from '@/components/run/run-list';
import { SheetHeader } from '@/components/sheet-header';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { recentRunsQuery } from '@/lib/runs';

/** Runs shown at first, and added by each "Show more". */
const PAGE = 50;

/** Every run you have logged, newest first. */
export default function RunsScreen() {
  const [pages, setPages] = useState(1);
  const runs = useQuery({ ...recentRunsQuery(pages * PAGE), placeholderData: keepPreviousData });

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.container}>
        <SheetHeader onClose={() => router.back()} />
        <ScrollView contentContainerStyle={styles.content}>
          <ThemedText type="subtitle">Runs</ThemedText>
          {runs.error ? <LoadError message={runs.error.message} /> : null}
          {runs.isPending ? <ThemedText themeColor="textSecondary">Loading…</ThemedText> : null}
          {runs.data?.length === 0 ? <ThemedText themeColor="textSecondary">Runs you log show up here.</ThemedText> : null}
          {runs.data ? <RunList runs={runs.data} /> : null}
          {runs.data && runs.data.length >= pages * PAGE ? (
            <Button label="Show more" kind="secondary" onPress={() => setPages(pages + 1)} />
          ) : null}
          <Button label="Log a run" icon="plus" onPress={() => router.navigate('/run-edit')} />
        </ScrollView>
      </SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: Spacing.four, gap: Spacing.three },
});
