import { MUSCLE_GROUPS, muscleLabel, type MuscleCounts, type MuscleGroupId } from '@hh/shared';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';

const GROUPS = Object.keys(MUSCLE_GROUPS) as MuscleGroupId[];

/** "1", "1.5", and a half as ".5". */
export function formatSets(count: number): string {
  const text = Number.isInteger(count) ? String(count) : count.toFixed(1);
  return text.replace(/^0\./, '.');
}

/** This week's sets per muscle group. Untrained groups are grey. A tap shows that group's muscles. */
export function MuscleSummary({ counts }: { counts: MuscleCounts }) {
  const [open, setOpen] = useState<MuscleGroupId | null>(null);
  // Equal counts keep table order; Array.sort is stable.
  const groups = [...GROUPS].sort((a, b) => counts.groups[b] - counts.groups[a]);

  return (
    <View style={styles.list}>
      {groups.map((group) => {
        const count = counts.groups[group];
        const expanded = open === group;
        const quiet = count === 0;
        return (
          <View key={group}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${muscleLabel(group)}, ${formatSets(count)} sets`}
              accessibilityState={{ expanded }}
              onPress={() => setOpen(expanded ? null : group)}>
              <ThemedView type="backgroundElement" style={styles.row}>
                <ThemedText type="smallBold" themeColor={quiet ? 'textSecondary' : undefined} style={styles.name}>
                  {muscleLabel(group)}
                </ThemedText>
                <ThemedText type="smallBold" themeColor={quiet ? 'textSecondary' : undefined}>
                  {formatSets(count)}
                </ThemedText>
              </ThemedView>
            </Pressable>
            {expanded ? (
              <View style={styles.details}>
                {MUSCLE_GROUPS[group].map((id) => {
                  const detailed = counts.detailed[id];
                  return (
                    <View key={id} style={styles.detailRow}>
                      <ThemedText type="small" themeColor={detailed === 0 ? 'textSecondary' : undefined} style={styles.name}>
                        {muscleLabel(id)}
                      </ThemedText>
                      <ThemedText type="small" themeColor={detailed === 0 ? 'textSecondary' : undefined}>
                        {formatSets(detailed)}
                      </ThemedText>
                    </View>
                  );
                })}
                {counts.unspecified[group] > 0 ? (
                  <View style={styles.detailRow}>
                    <ThemedText type="small" style={styles.name}>
                      Unspecified
                    </ThemedText>
                    <ThemedText type="small">{formatSets(counts.unspecified[group])}</ThemedText>
                  </View>
                ) : null}
              </View>
            ) : null}
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: Spacing.two },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, padding: Spacing.three, borderRadius: Spacing.three },
  name: { flex: 1 },
  details: { paddingTop: Spacing.two, paddingLeft: Spacing.four, gap: Spacing.two },
  detailRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
});
