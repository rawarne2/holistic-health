import type { TargetSuggestion } from '@hh/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRef } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/button';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Radius, Spacing } from '@/constants/theme';
import { decideSuggestion, suggestionQuery } from '@/lib/review';
import { grouped } from '@/lib/target-text';
import { targetsQuery } from '@/lib/targets';

const TEXT = {
  protein: {
    title: 'A nearer protein target?',
    why: 'Your protein averaged well under the target. A number closer to what you eat now can be easier to build on. Your calories stay the same.',
  },
  pace: {
    title: 'A gentler pace?',
    why: 'Your calories averaged over the target. A little more room each day means a slower pace, and it can be easier to keep.',
  },
} as const;

/** The one change a week can suggest. Nothing changes until you approve it, and only your targets ever do. */
export function SuggestionCard({ start, suggestion }: { start: string; suggestion: TargetSuggestion }) {
  const queryClient = useQueryClient();
  // Set synchronously on tap, so a quick double tap decides once. The database settles anything else.
  const deciding = useRef(false);
  const decide = useMutation({
    mutationFn: (approve: boolean) => decideSuggestion(start, suggestion, approve),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: suggestionQuery(start).queryKey });
      await queryClient.invalidateQueries({ queryKey: targetsQuery.queryKey });
    },
    onSettled: () => {
      deciding.current = false;
    },
  });
  function choose(approve: boolean) {
    if (deciding.current) return;
    deciding.current = true;
    decide.mutate(approve);
  }

  const { title, why } = TEXT[suggestion.kind];
  const { before, after } = suggestion;
  const changes = [
    { label: 'Calories', from: before.kcal, to: after.kcal, unit: ' kcal' },
    { label: 'Protein', from: before.protein_g, to: after.protein_g, unit: ' g' },
    { label: 'Carbs', from: before.carbs_g, to: after.carbs_g, unit: ' g' },
  ].filter(({ from, to }) => from !== to);

  return (
    <ThemedView type="backgroundElement" style={styles.card}>
      <ThemedText type="heading">{title}</ThemedText>
      <ThemedText themeColor="textSecondary">{why}</ThemedText>
      {changes.map(({ label, from, to, unit }) => (
        <View
          key={label}
          accessible
          accessibilityLabel={`${label}, from ${from} to ${to}${unit}`}
          style={styles.row}>
          <ThemedText>{label}</ThemedText>
          <ThemedText type="smallBold" style={styles.numbers}>{`${grouped(from)} → ${grouped(to)}${unit}`}</ThemedText>
        </View>
      ))}
      <View style={styles.actions}>
        <Button label={decide.isPending ? 'Saving…' : 'Approve from today'} disabled={decide.isPending} onPress={() => choose(true)} />
        <Button label="Not now" kind="secondary" disabled={decide.isPending} onPress={() => choose(false)} />
      </View>
      {decide.error ? <ThemedText themeColor="danger">{decide.error.message}</ThemedText> : null}
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  card: { padding: Spacing.three, borderRadius: Radius.card, gap: Spacing.two },
  row: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: Spacing.one },
  numbers: { fontSize: 16, lineHeight: 24, fontVariant: ['tabular-nums'] },
  actions: { gap: Spacing.two, paddingTop: Spacing.one },
});
