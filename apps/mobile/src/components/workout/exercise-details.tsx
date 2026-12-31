import { muscleLabel } from '@hh/shared';
import { useQuery } from '@tanstack/react-query';
import { SymbolView } from 'expo-symbols';
import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { Button } from '@/components/button';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { equipmentLabel } from '@/lib/equipment';
import { exerciseDetailsQuery, type ExerciseDetails } from '@/lib/exercise-details';
import { displayName } from '@/lib/exercise-name';

/** One exercise, loaded by its id: its muscles, equipment and written steps. It only shows. */
export function ExerciseDetailsView({ id }: { id: string }) {
  const details = useQuery(exerciseDetailsQuery(id));
  if (details.data) return <Details {...details.data} />;
  if (details.error) {
    return (
      <View style={styles.content}>
        <ThemedText themeColor="danger">{details.error.message}</ThemedText>
        <Button label="Try again" kind="secondary" onPress={() => void details.refetch()} />
      </View>
    );
  }
  return <ThemedText style={styles.content}>{details.isPending ? 'Loading…' : 'This exercise is no longer here.'}</ThemedText>;
}

function Details({ name, isMine, equipment, main, secondary, steps }: ExerciseDetails) {
  return (
    <ScrollView contentContainerStyle={styles.content}>
      <ThemedText type="subtitle">{displayName(name)}</ThemedText>
      <DemoPlaceholder />
      {main || secondary.length > 0 || equipment ? (
        <ThemedView type="backgroundElement" style={styles.card}>
          {main ? <Fact label="Main muscle">{muscleLabel(main)}</Fact> : null}
          {secondary.length > 0 ? <Fact label="Also works">{secondary.map(muscleLabel).join(', ')}</Fact> : null}
          {equipment ? <Fact label="Equipment">{equipmentLabel(equipment)}</Fact> : null}
        </ThemedView>
      ) : null}
      <ThemedView type="backgroundElement" style={styles.card}>
        <ThemedText type="heading">How to do it</ThemedText>
        {steps.length === 0 ? (
          <ThemedText themeColor="textSecondary">
            {isMine ? 'You added this exercise, so it has no written steps.' : 'No written steps for this one yet.'}
          </ThemedText>
        ) : (
          steps.map((step, index) => (
            // One stop for VoiceOver: "3, Lower the bar".
            <View key={index} accessible style={styles.step}>
              <ThemedText themeColor="textSecondary" style={styles.number}>
                {index + 1}
              </ThemedText>
              <ThemedText style={styles.grow}>{step}</ThemedText>
            </View>
          ))
        )}
      </ThemedView>
    </ScrollView>
  );
}

/** Where a demo of the exercise will go. The dataset's own pictures are not licensed, so they are never shown. */
function DemoPlaceholder() {
  const theme = useTheme();
  return (
    <View accessible accessibilityLabel="Demo coming later" style={[styles.demo, { borderColor: theme.textSecondary }]}>
      <SymbolView name={{ ios: 'video', android: 'videocam', web: 'videocam' }} size={28} tintColor={theme.textSecondary} />
      <ThemedText themeColor="textSecondary" style={styles.demoText}>
        Demo coming later
      </ThemedText>
    </View>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <View accessible>
      <ThemedText type="small" themeColor="textSecondary">
        {label}
      </ThemedText>
      <ThemedText>{children}</ThemedText>
    </View>
  );
}

const styles = StyleSheet.create({
  content: { padding: Spacing.four, gap: Spacing.three },
  card: { padding: Spacing.three, borderRadius: Radius.card, gap: Spacing.three },
  demo: {
    minHeight: 140,
    padding: Spacing.three,
    borderRadius: Radius.card,
    borderWidth: 1,
    borderStyle: 'dashed',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.two,
  },
  demoText: { textAlign: 'center' },
  step: { flexDirection: 'row', gap: Spacing.three },
  number: { minWidth: 20, fontVariant: ['tabular-nums'] },
  grow: { flex: 1 },
});
