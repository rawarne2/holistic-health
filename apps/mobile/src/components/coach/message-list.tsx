import type { Ref } from 'react';
import { FlatList, Pressable, ScrollView, StyleSheet, type FlatListInstance } from 'react-native';

import { MessageBubble } from '@/components/coach/message-bubble';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Radius, Spacing } from '@/constants/theme';
import type { OutgoingMessage, ThreadItem } from '@/lib/coach-logic';

const STARTERS = ['How am I doing today?', "What's left to eat today?", "What's my training this week?"];

type Props = {
  ref: Ref<FlatListInstance>;
  /** Newest first. */
  thread: ThreadItem[];
  /** Something is being sent or cleared, or a reply is being written: starters and Try again wait. */
  busy: boolean;
  onStarter: (question: string) => void;
  onRetry: (message: OutgoingMessage) => void;
};

/** The conversation, newest at the bottom, or three questions to start with. */
export function MessageList({ ref, thread, busy, onStarter, onRetry }: Props) {
  if (thread.length === 0) {
    return (
      <ScrollView style={styles.list} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
        <ThemedText themeColor="textSecondary">Ask about your food, your workouts or your plan.</ThemedText>
        {STARTERS.map((question) => (
          <Pressable
            key={question}
            accessibilityRole="button"
            accessibilityHint="Sends this question to the coach"
            accessibilityState={{ disabled: busy }}
            disabled={busy}
            onPress={() => onStarter(question)}
            style={({ pressed }) => (busy || pressed ? styles.dimmed : null)}>
            <ThemedView type="backgroundElement" style={styles.starter}>
              <ThemedText themeColor="accent">{question}</ThemedText>
            </ThemedView>
          </Pressable>
        ))}
      </ScrollView>
    );
  }
  return (
    <FlatList
      ref={ref}
      // Upside down, so it rests at the newest message and stays there when a reply grows or the keyboard opens.
      inverted
      data={thread}
      keyExtractor={(item) => item.key}
      renderItem={({ item }) => <MessageBubble item={item} retryDisabled={busy} onRetry={onRetry} />}
      // Without it, a change to `busy` alone would not redraw the rows.
      extraData={busy}
      style={styles.list}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
    />
  );
}

const styles = StyleSheet.create({
  list: { flex: 1 },
  content: { paddingHorizontal: Spacing.four, paddingVertical: Spacing.three, gap: Spacing.two },
  starter: { padding: Spacing.three, borderRadius: Radius.card },
  dimmed: { opacity: 0.5 },
});
