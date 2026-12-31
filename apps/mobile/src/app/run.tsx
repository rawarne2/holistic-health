import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { ScrollView, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { LoadError } from '@/components/load-error';
import { RunDetails } from '@/components/run/run-details';
import { SheetHeader } from '@/components/sheet-header';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { useDistanceUnit } from '@/hooks/use-distance-unit';
import { planQuery } from '@/lib/plan';
import { closedNames } from '@/lib/plan-logic';
import { dayRunsQuery, deleteRun, runQuery, RUNS_KEY } from '@/lib/runs';

/** One run, with Edit and Delete. */
export default function RunScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const queryClient = useQueryClient();
  const unit = useDistanceUnit();
  const run = useQuery(runQuery(id));
  // For the name of the planned run it closed: that depends on the day's other runs too.
  const plan = useQuery(planQuery);
  const sameDay = useQuery({ ...dayRunsQuery(new Date(run.data?.started_at ?? 0)), enabled: Boolean(run.data) });
  const planned = plan.data && sameDay.data && run.data ? closedNames(plan.data, sameDay.data).get(run.data.id) : undefined;

  const remove = useMutation({
    mutationFn: () => deleteRun(id),
    onSuccess: () => {
      router.back();
      void queryClient.invalidateQueries({ queryKey: RUNS_KEY });
      // The check-in and the weekly review, which count runs, are under this key.
      void queryClient.invalidateQueries({ queryKey: ['meals'] });
    },
  });

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.container}>
        <SheetHeader onClose={() => router.back()} />
        <ScrollView contentContainerStyle={styles.content}>
          {run.data && unit ? (
            <RunDetails
              run={run.data}
              plannedName={planned ?? null}
              unit={unit}
              busy={remove.isPending || remove.isSuccess}
              onEdit={() => router.navigate({ pathname: '/run-edit', params: { id } })}
              onDelete={() => remove.mutate()}
            />
          ) : run.error ? (
            <LoadError message={run.error.message} />
          ) : (
            <ThemedText>{run.isSuccess && !run.data ? 'This run is no longer there.' : 'Loading…'}</ThemedText>
          )}
          {remove.error ? <ThemedText themeColor="danger">{remove.error.message}</ThemedText> : null}
        </ScrollView>
      </SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: Spacing.four, gap: Spacing.three },
});
