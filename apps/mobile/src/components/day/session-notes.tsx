import type { SessionExtras } from '@hh/shared';
import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { clockTime } from '@/lib/plan-form';

/** "Effort 7 to 8 of 10", or "" when none is planned. */
export function effortText({ effort_low, effort_high }: Pick<SessionExtras, 'effort_low' | 'effort_high'>): string {
  if (effort_low === null) return '';
  return `Effort ${effort_low === effort_high ? effort_low : `${effort_low} to ${effort_high}`} of 10`;
}

/** What a dated plan says about a session: when, how hard, the steps, why, and the note. Only what is there. */
export function SessionNotes({ extras }: { extras: SessionExtras }) {
  const first = [extras.start_time === null ? '' : clockTime(extras.start_time), effortText(extras), extras.lighter ? 'Lighter' : ''].filter(Boolean).join(' · ');
  const lines = [first, extras.steps, extras.reason && `Why: ${extras.reason}`, extras.note].filter(Boolean);
  if (lines.length === 0) return null;
  return (
    <View style={styles.notes}>
      {lines.map((line, index) => (
        <ThemedText key={index} type="small">
          {line}
        </ThemedText>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({ notes: { gap: Spacing.one } });
