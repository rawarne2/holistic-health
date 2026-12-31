import { climbText, distanceText, paceText, runTime, runTitle, splitRows, type DistanceUnit, type Run } from '@hh/shared';
import { SymbolView } from 'expo-symbols';
import { Alert, StyleSheet, View } from 'react-native';

import { Button } from '@/components/button';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Radius, Spacing } from '@/constants/theme';
import { useLargeText } from '@/hooks/use-large-text';
import { useTheme } from '@/hooks/use-theme';
import { dayName } from '@/lib/day';
import { runWhen } from '@/lib/run-text';

/** "From Apple Watch and Strava", or "Typed in". */
function sourceText({ source, apps }: Run): string {
  if (apps.length > 0) return `From ${[...new Set(apps)].join(' and ')}`;
  return source === 'typed' ? 'Typed in' : 'From Apple Health';
}

type Props = {
  run: Run;
  /** The planned session it closed. */
  plannedName: string | null;
  unit: DistanceUnit;
  busy: boolean;
  onEdit: () => void;
  onDelete: () => void;
};

/** Everything a run holds. What is missing is not shown, and nothing is filled in with a zero. */
export function RunDetails({ run, plannedName, unit, busy, onEdit, onDelete }: Props) {
  const theme = useTheme();
  const largeText = useLargeText();
  const title = runTitle(run.kind, plannedName);
  const heart = [run.avg_hr === null ? null : `${run.avg_hr} average`, run.max_hr === null ? null : `${run.max_hr} highest`].filter(Boolean);
  const splits = splitRows(run);
  // Down the first column, then the second; one column at large text.
  const half = largeText ? splits.length : Math.ceil(splits.length / 2);
  const columns = [splits.slice(0, half), splits.slice(half)].filter((column) => column.length > 0);

  function confirmDelete() {
    Alert.alert('Delete this run?', `${title}, ${dayName(new Date(run.started_at))}`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: onDelete },
    ]);
  }

  return (
    <>
      <View style={styles.top}>
        <ThemedText themeColor="textSecondary">{runWhen(run.started_at)}</ThemedText>
        <ThemedText type="subtitle">{title}</ThemedText>
        {plannedName ? (
          <View accessible style={styles.planned}>
            <SymbolView name={{ ios: 'checkmark', android: 'check', web: 'check' }} size={14} weight="semibold" tintColor={theme.accent} />
            <ThemedText type="smallBold" themeColor="accent">
              Planned
            </ThemedText>
          </View>
        ) : null}
      </View>

      <ThemedView type="backgroundElement" style={styles.card}>
        <View style={styles.numbers}>
          <Fact label="Distance" value={distanceText(run.distance_m, unit)} big />
          <Fact label="Time" value={runTime(run.seconds)} big />
          <Fact label="Pace" value={paceText(run.distance_m, run.seconds, unit)} big />
        </View>
        {heart.length > 0 ? <Fact label="Heart rate" value={heart.join(', ')} /> : null}
        {run.climb_m !== null ? <Fact label="Climb" value={climbText(run.climb_m, unit)} /> : null}
        {run.effort !== null ? <Fact label="Effort" value={`${run.effort} of 10`} /> : null}
        {run.indoor ? <Fact label="Where" value="Indoors" /> : null}
        {run.note ? <Fact label="Note" value={run.note} /> : null}
      </ThemedView>

      {splits.length > 0 ? (
        <ThemedView type="backgroundElement" style={styles.card}>
          <ThemedText type="heading">Splits</ThemedText>
          <View style={styles.columns}>
            {columns.map((column, i) => (
              <View key={i} style={styles.column}>
                {column.map(({ label, time }) => (
                  <View key={label} accessible style={styles.split}>
                    <ThemedText themeColor="textSecondary">{label}</ThemedText>
                    <ThemedText style={styles.time}>{time}</ThemedText>
                  </View>
                ))}
              </View>
            ))}
          </View>
        </ThemedView>
      ) : null}

      <ThemedText type="small" themeColor="textSecondary">
        {sourceText(run)}
      </ThemedText>
      <Button label="Edit" kind="secondary" disabled={busy} onPress={onEdit} />
      <Button label={busy ? 'Deleting…' : 'Delete'} kind="destructive" disabled={busy} onPress={confirmDelete} />
    </>
  );
}

function Fact({ label, value, big = false }: { label: string; value: string; big?: boolean }) {
  return (
    <View accessible>
      <ThemedText type="small" themeColor="textSecondary">
        {label}
      </ThemedText>
      <ThemedText style={big ? styles.big : styles.time}>{value}</ThemedText>
    </View>
  );
}

const styles = StyleSheet.create({
  top: { gap: Spacing.one },
  planned: { flexDirection: 'row', alignItems: 'center', gap: Spacing.one },
  card: { padding: Spacing.three, borderRadius: Radius.card, gap: Spacing.three },
  // Wraps, so large text puts them under each other.
  numbers: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: Spacing.three },
  big: { fontSize: 22, lineHeight: 28, fontWeight: 700, fontVariant: ['tabular-nums'] },
  columns: { flexDirection: 'row', gap: Spacing.four },
  column: { flex: 1, gap: Spacing.two },
  split: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', columnGap: Spacing.two },
  time: { fontVariant: ['tabular-nums'] },
});
