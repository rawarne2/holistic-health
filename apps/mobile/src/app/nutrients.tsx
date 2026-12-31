import { dayMicronutrients, type Micronutrient, type MicronutrientTotal } from '@hh/shared';
import { useQuery } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/button';
import { Bar } from '@/components/day/totals-card';
import { SheetHeader } from '@/components/sheet-header';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Radius, Spacing } from '@/constants/theme';
import { useQuietHours } from '@/hooks/use-quiet-hours';
import { clampToToday, dayFromKey, dayName } from '@/lib/day';
import { foodNutrientsQuery } from '@/lib/food-nutrients';
import { mealsQuery } from '@/lib/meals';
import { amountText, incompleteText, percentText, sourceText, spokenTotal, unlistedText } from '@/lib/nutrient-text';

const GROUPS: { group: Micronutrient['group']; title: string }[] = [
  { group: 'vitamins', title: 'Vitamins' },
  { group: 'minerals', title: 'Minerals' },
  { group: 'other', title: 'Other' },
];

/** The day in `day` (never past today), or today when it is missing or not a day. */
function dayOf(day: string | undefined): Date {
  try {
    return clampToToday(dayFromKey(day ?? ''));
  } catch {
    return new Date();
  }
}

/** The vitamins and minerals of one day's food, next to the Daily Values. It only shows: no total is good or bad. */
export default function NutrientsScreen() {
  // `without` is a meal deleted a moment ago, which the day's totals no longer count while it can be brought back.
  const { day, without } = useLocalSearchParams<{ day?: string; without?: string }>();
  // Read once, so a screen open past midnight stays on its day.
  const [date] = useState(() => dayOf(day));
  const quiet = useQuietHours();
  const meals = useQuery(mealsQuery(date));
  const counted = (meals.data ?? []).filter(({ id }) => id !== without);
  const foods = useQuery({ ...foodNutrientsQuery(counted), enabled: meals.isSuccess });
  const error = meals.error ?? foods.error;

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.container}>
        <SheetHeader onClose={() => router.back()} />
        {quiet ? (
          // Only when opened by a link: what leads here is hidden then too.
          <ThemedText style={styles.content}>There&apos;s nothing to show here right now.</ThemedText>
        ) : quiet === false && meals.data && foods.data ? (
          <Totals date={date} totals={dayMicronutrients(counted.flatMap((meal) => meal.meal_items), foods.data)} />
        ) : error ? (
          <View style={styles.content}>
            <ThemedText themeColor="danger">{error.message}</ThemedText>
            <Button label="Try again" kind="secondary" onPress={() => void (meals.isError ? meals : foods).refetch()} />
          </View>
        ) : (
          <ThemedText style={styles.content}>Loading…</ThemedText>
        )}
      </SafeAreaView>
    </ThemedView>
  );
}

function Totals({ date, totals }: { date: Date; totals: MicronutrientTotal[] }) {
  const known = totals.filter(({ amount }) => amount !== null);
  const unlisted = unlistedText(totals);
  const incomplete = incompleteText(known);
  return (
    <ScrollView contentContainerStyle={styles.content}>
      <View>
        <ThemedText type="subtitle">Vitamins and minerals</ThemedText>
        <ThemedText themeColor="textSecondary">{dayName(date)}</ThemedText>
      </View>
      {known.length === 0 ? (
        <ThemedText>None of the food logged on this day lists vitamins or minerals.</ThemedText>
      ) : (
        <>
          <ThemedText themeColor="textSecondary">
            The percentages are of the Daily Values on US food labels, which are general figures for adults.
            {incomplete ? ` ${incomplete}` : null}
          </ThemedText>
          {GROUPS.map(({ group, title }) => {
            const rows = known.filter(({ nutrient }) => nutrient.group === group);
            return rows.length > 0 ? (
              <ThemedView key={group} type="backgroundElement" style={styles.card}>
                <ThemedText type="heading">{title}</ThemedText>
                {rows.map((total) => (
                  <Row key={total.nutrient.key} total={total} />
                ))}
              </ThemedView>
            ) : null;
          })}
          {unlisted ? (
            <ThemedText type="small" themeColor="textSecondary">
              {unlisted}
            </ThemedText>
          ) : null}
        </>
      )}
    </ScrollView>
  );
}

/** One nutrient: its amount and percentage over a bar that is full at the Daily Value, and no different past it. */
function Row({ total }: { total: MicronutrientTotal }) {
  const { label, unit, dailyValue } = total.nutrient;
  const amount = total.amount ?? 0;
  const source = sourceText(total);
  return (
    <View accessible accessibilityLabel={spokenTotal(total)} style={styles.row}>
      <View style={styles.line}>
        <ThemedText>{label}</ThemedText>
        <ThemedText themeColor="textSecondary" style={styles.numbers}>
          {`${amountText(amount, unit)} · ${percentText(total)}`}
        </ThemedText>
      </View>
      <Bar eaten={amount} target={dailyValue} height={4} />
      {source ? (
        <ThemedText type="small" themeColor="textSecondary">
          {source}
        </ThemedText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: Spacing.four, gap: Spacing.three },
  card: { padding: Spacing.three, borderRadius: Radius.card, gap: Spacing.three },
  row: { gap: Spacing.one },
  // At large text the numbers go under the name.
  line: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', columnGap: Spacing.three },
  numbers: { fontVariant: ['tabular-nums'] },
});
