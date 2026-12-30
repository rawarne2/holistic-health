import { weightChange, weightTrend } from '@hh/shared';
import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Button } from '@/components/button';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { WeightChartView } from '@/components/weight/weight-chart';
import { Radius, Spacing } from '@/constants/theme';
import { useQuietHours } from '@/hooks/use-quiet-hours';
import { dayFromKey, dayName } from '@/lib/day';
import { unitsQuery } from '@/lib/targets';
import { changeText, UNIT_WORDS, weightText, weightUnit } from '@/lib/weight-text';
import { weightsQuery } from '@/lib/weights';

const openWeights = () => router.navigate('/weight');

/**
 * Your weight as a trend, or one quiet line until you log one. It never asks for a weight and never says whether a
 * change is good. In the quiet hours it is simply not here.
 */
export function WeightCard({ today }: { today: string }) {
  const quiet = useQuietHours();
  // Its height is kept while the answer is on its way, so coming back never moves the page.
  const [height, setHeight] = useState(0);
  if (quiet) return null;
  if (quiet === null) return <View style={{ height }} />;
  return (
    <View onLayout={(event) => setHeight(event.nativeEvent.layout.height)}>
      <Weights today={today} />
    </View>
  );
}

function Weights({ today }: { today: string }) {
  const weights = useQuery(weightsQuery);
  const units = useQuery(unitsQuery);
  const error = weights.error ?? units.error;

  if (!weights.data || !units.data) {
    // Nothing while it loads: most people never log a weight, and have nothing to wait for.
    return error ? (
      <ThemedView type="backgroundElement" style={styles.card}>
        <ThemedText type="heading">Body weight</ThemedText>
        <ThemedText themeColor="danger">{error.message}</ThemedText>
      </ThemedView>
    ) : null;
  }

  const unit = weightUnit(units.data);
  const points = weightTrend(weights.data);
  const last = points.at(-1);
  if (!last) {
    return (
      <ThemedView type="backgroundElement" style={[styles.card, styles.line]}>
        <ThemedText themeColor="textSecondary">Body weight</ThemedText>
        <Pressable accessibilityRole="button" accessibilityLabel="Log weight" hitSlop={Spacing.two} onPress={openWeights}>
          <ThemedText type="linkPrimary">Log weight</ThemedText>
        </Pressable>
      </ThemedView>
    );
  }

  const change = weightChange(points, today);
  const trend = weightText(last.trend_kg, unit);
  const on = `Trend on ${dayName(dayFromKey(last.day))}`;
  return (
    <ThemedView type="backgroundElement" style={styles.card}>
      <ThemedText type="heading">Body weight</ThemedText>
      <View accessible accessibilityLabel={`${on}, ${trend.replace(unit, UNIT_WORDS[unit])}`}>
        <ThemedText style={styles.trend}>{trend}</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          {on}
        </ThemedText>
      </View>
      {change === null ? null : <ThemedText>{changeText(change, unit)}</ThemedText>}
      <WeightChartView points={points} unit={unit} today={today} />
      <ThemedText type="small" themeColor="textSecondary">
        Single days go up and down, mostly with water. The trend evens that out.
      </ThemedText>
      <Button label="Log weight" accessibilityLabel="Log weight, or change a past one" kind="secondary" onPress={openWeights} />
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  card: { padding: Spacing.three, borderRadius: Radius.card, gap: Spacing.two },
  line: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' },
  trend: { fontSize: 28, lineHeight: 34, fontWeight: 700 },
});
