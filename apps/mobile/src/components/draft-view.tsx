import type { CaptureDraft } from '@hh/shared';
import { StyleSheet } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';

type Props = {
  draft: CaptureDraft;
};

/**
 * An "unclear" draft from the capture API, shown read-only: the AI could not tell what it was.
 * Meals go straight into the tray; a workout draft is handled by the capture screen's "Add to workout".
 */
export function DraftView({ draft }: Props) {
  if (draft.kind === 'meal') return null;

  return (
    <ThemedView type="backgroundElement" style={styles.card}>
      <ThemedText>{draft.question ?? 'Could not tell what that was.'}</ThemedText>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  card: { padding: Spacing.three, borderRadius: Spacing.three, gap: Spacing.two },
});
