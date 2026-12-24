import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { TextLink } from '@/components/workout/exercise-choices';
import { Radius, Spacing } from '@/constants/theme';
import type { ThreadItem } from '@/lib/coach-logic';

export const failedText = (stuck: boolean) => (stuck ? 'The reply is taking too long.' : "The coach couldn't answer.");

type Props = {
  item: ThreadItem;
  /** Try again waits: something is being sent, or another reply is being written. */
  retryDisabled: boolean;
  onRetry: (message: { id: string; text: string }) => void;
};

/** One message: yours on the right, the coach's (or "Thinking…", or what went wrong) on the left. */
export function MessageBubble({ item, retryDisabled, onRetry }: Props) {
  if (item.kind === 'yours') {
    return (
      <ThemedView type="accent" style={[styles.bubble, styles.yours]}>
        <ThemedText themeColor="onAccent" accessibilityLabel={`You: ${item.text}`}>
          {item.text}
        </ThemedText>
      </ThemedView>
    );
  }
  return (
    <ThemedView type="backgroundElement" style={[styles.bubble, styles.coach]}>
      {item.kind === 'reply' ? (
        <ThemedText accessibilityLabel={`Coach: ${item.text}`}>{item.text}</ThemedText>
      ) : item.kind === 'thinking' ? (
        <ThemedText themeColor="textSecondary" accessibilityLabel="The coach is thinking">
          Thinking…
        </ThemedText>
      ) : (
        <View style={styles.failed}>
          <ThemedText themeColor="danger">{failedText(item.stuck)}</ThemedText>
          <TextLink
            label="Try again"
            disabled={retryDisabled}
            onPress={() => onRetry({ id: item.messageId, text: item.question })}
          />
        </View>
      )}
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  bubble: { maxWidth: '85%', paddingVertical: Spacing.two, paddingHorizontal: Spacing.three, borderRadius: Radius.card },
  yours: { alignSelf: 'flex-end' },
  coach: { alignSelf: 'flex-start' },
  failed: { alignItems: 'flex-start' },
});
