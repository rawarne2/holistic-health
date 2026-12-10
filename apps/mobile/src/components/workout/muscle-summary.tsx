import { MUSCLE_GROUPS, muscleLabel, type MuscleCounts, type MuscleGroupId } from '@hh/shared';
import { SymbolView } from 'expo-symbols';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

const GROUPS = Object.keys(MUSCLE_GROUPS) as MuscleGroupId[];
/** How many groups show before "Show all". */
const TOP_GROUPS = 5;

/** "1", "1.5", and a half as ".5". */
export function formatSets(count: number): string {
  const text = Number.isInteger(count) ? String(count) : count.toFixed(1);
  return text.replace(/^0\./, '.');
}

/**
 * This week's sets per muscle group, in one card, most-trained first. Only the top few show until you
 * tap "Show all", so the list stays short. A tap on a group shows its muscles.
 */
export function MuscleSummary({ counts }: { counts: MuscleCounts }) {
  const theme = useTheme();
  const [open, setOpen] = useState<MuscleGroupId | null>(null);
  const [showAll, setShowAll] = useState(false);
  // Equal counts keep table order; Array.sort is stable.
  const sorted = [...GROUPS].sort((a, b) => counts.groups[b] - counts.groups[a]);
  const top = sorted.filter((group) => counts.groups[group] > 0).slice(0, TOP_GROUPS);
  const groups = showAll ? sorted : top;
  const hidden = sorted.length - top.length;

  return (
    <ThemedView type="backgroundElement" style={styles.card}>
      {groups.map((group, index) => {
        const count = counts.groups[group];
        const expanded = open === group;
        const quiet = count === 0;
        return (
          <View key={group} style={index > 0 ? [styles.divided, { borderTopColor: theme.separator }] : null}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${muscleLabel(group)}, ${formatSets(count)} sets`}
              accessibilityState={{ expanded }}
              onPress={() => setOpen(expanded ? null : group)}
              style={styles.row}>
              <ThemedText themeColor={quiet ? 'textSecondary' : undefined} style={styles.name}>
                {muscleLabel(group)}
              </ThemedText>
              <ThemedText type="smallBold" themeColor={quiet ? 'textSecondary' : undefined} style={styles.count}>
                {formatSets(count)} {count === 1 ? 'set' : 'sets'}
              </ThemedText>
              <SymbolView
                name={{ ios: expanded ? 'chevron.up' : 'chevron.down', android: 'expand_more', web: 'expand_more' }}
                size={12}
                weight="semibold"
                tintColor={theme.textSecondary}
              />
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
                      <ThemedText type="small" themeColor={detailed === 0 ? 'textSecondary' : undefined} style={styles.count}>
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
                    <ThemedText type="small" style={styles.count}>
                      {formatSets(counts.unspecified[group])}
                    </ThemedText>
                  </View>
                ) : null}
              </View>
            ) : null}
          </View>
        );
      })}
      {hidden > 0 ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => setShowAll(!showAll)}
          style={[styles.row, groups.length > 0 ? [styles.divided, { borderTopColor: theme.separator }] : null]}>
          <ThemedText type="linkPrimary">
            {showAll ? 'Show fewer' : `Show all ${sorted.length} groups`}
          </ThemedText>
        </Pressable>
      ) : null}
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: Radius.card, paddingHorizontal: Spacing.three },
  divided: { borderTopWidth: StyleSheet.hairlineWidth },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, minHeight: 48 },
  name: { flex: 1 },
  count: { fontVariant: ['tabular-nums'] },
  details: { paddingBottom: Spacing.three, paddingLeft: Spacing.three, paddingRight: Spacing.four, gap: Spacing.two },
  detailRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
});
