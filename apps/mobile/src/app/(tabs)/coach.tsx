import type { CoachMessage } from '@hh/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useFocusEffect, useIsFocused, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AccessibilityInfo, Alert, KeyboardAvoidingView, ScrollView, StyleSheet, View, type FlatListInstance } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/button';
import { Composer } from '@/components/coach/composer';
import { failedText } from '@/components/coach/message-bubble';
import { MessageList } from '@/components/coach/message-list';
import { IconButton } from '@/components/icon-button';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { useTrayBarBottom } from '@/components/tray-bar';
import { WorkoutBar } from '@/components/workout/workout-bar';
import { Spacing } from '@/constants/theme';
import { useEarlier } from '@/ctx/earlier';
import { useWorkoutBarSpace } from '@/hooks/use-bar-space';
import { useClearChat } from '@/hooks/use-clear-chat';
import { QUIET_HOURS_KEY } from '@/hooks/use-quiet-hours';
import { useTheme } from '@/hooks/use-theme';
import { aiConsentQuery } from '@/lib/ai-consent';
import { askCoach, coachQuery, newMessageId } from '@/lib/coach';
import {
  arrivals,
  attemptFor,
  hasSafetyReply,
  isWaiting,
  joinThread,
  sendableText,
  textAfterSend,
  withSent,
  type OutgoingMessage,
  type ThreadItem,
} from '@/lib/coach-logic';
import { GETTING_STARTED_KEY } from '@/lib/getting-started-logic';

/** How often to look for a reply that is being written. */
const POLL_MS = 2000;
/** What is asked, suggested or shown only outside the quiet hours: check-ins, the weekly suggestion, setting targets, and weight. */
const QUIET_QUERIES = [['meals', 'check-in'], ['target-suggestion'], GETTING_STARTED_KEY, QUIET_HOURS_KEY];

/** One ongoing conversation with the coach, once you have allowed AI features. */
export default function CoachScreen() {
  const consent = useQuery(aiConsentQuery);
  const bottom = useTrayBarBottom() + useWorkoutBarSpace();

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
        {consent.data ? (
          <Chat bottom={bottom} />
        ) : (
          <>
            <Header />
            <ScrollView contentContainerStyle={[styles.content, { paddingBottom: bottom + Spacing.three }]}>
              {consent.data === null ? (
                <>
                  <ThemedText>
                    Ask about your food, workouts, targets and plan. The coach answers from what you have logged, and
                    cannot change any of it.
                  </ThemedText>
                  <ThemedText themeColor="textSecondary">
                    It uses AI, so first see what is sent, and where.
                  </ThemedText>
                  <Button label="Set up the coach" onPress={() => router.navigate('/ai-consent')} />
                </>
              ) : (
                <LoadState error={consent.error} onRetry={() => void consent.refetch()} />
              )}
            </ScrollView>
          </>
        )}
      </SafeAreaView>
      <WorkoutBar />
    </ThemedView>
  );
}

/** `divided` draws a line under it, for messages to scroll beneath. */
function Header({ divided = false, children }: { divided?: boolean; children?: ReactNode }) {
  const theme = useTheme();
  return (
    <View style={[styles.header, divided ? { borderBottomColor: theme.separator, borderBottomWidth: StyleSheet.hairlineWidth } : null]}>
      <View style={styles.titleRow}>
        <ThemedText type="subtitle">Coach</ThemedText>
        {children}
      </View>
      <ThemedText type="small" themeColor="textSecondary">
        Can be wrong. Not medical advice.
      </ThemedText>
    </View>
  );
}

function LoadState({ error, onRetry }: { error: Error | null; onRetry: () => void }) {
  if (!error) return <ThemedText themeColor="textSecondary">Loading…</ThemedText>;
  return (
    <>
      <ThemedText themeColor="danger">{error.message}</ThemedText>
      <Button label="Try again" kind="secondary" onPress={onRetry} />
    </>
  );
}

/** When the messages were last looked for, found or not. The one clock for "stuck", so drawing and polling agree. */
const lookedAt = (query: { dataUpdatedAt: number; errorUpdatedAt: number }) =>
  Math.max(query.dataUpdatedAt, query.errorUpdatedAt);

/** `bottom` is the room the tab bar and the workout bar take. */
function Chat({ bottom }: { bottom: number }) {
  const queryClient = useQueryClient();
  const focused = useIsFocused();
  const { queryKey } = coachQuery;

  const messages = useQuery({
    ...coachQuery,
    // On other tabs too: the reply may start the quiet hours, and those tabs must hear of it. It ends with the reply,
    // or once that is stuck.
    refetchInterval: ({ state }) => (state.data && isWaiting(joinThread(state.data, lookedAt(state))) ? POLL_MS : false),
  });
  const { data: rows } = messages;
  const now = lookedAt(messages);
  const thread = useMemo(() => rows && joinThread(rows, now), [rows, now]);

  // The first focus is the mount, which already fetches. Later visits pick up a reply written meanwhile.
  const skipRefresh = useRef(true);
  useFocusEffect(
    useCallback(() => {
      if (skipRefresh.current) {
        skipRefresh.current = false;
        return;
      }
      void queryClient.invalidateQueries({ queryKey });
    }, [queryClient, queryKey]),
  );

  const { checkQuiet } = useEarlier();
  // A fixed safety reply may have started the quiet hours: what the other tabs were about to ask, suggest or show about
  // food and weight is dropped, and worked out again.
  const lastThread = useRef<ThreadItem[]>([]);
  useEffect(() => {
    if (!thread || !rows) return;
    const arrived = arrivals(lastThread.current, thread);
    lastThread.current = thread;
    if (!hasSafetyReply(arrived, rows)) return;
    void checkQuiet();
    // Reset, not refreshed: if they cannot be read again, nothing is asked.
    for (const quieted of QUIET_QUERIES) void queryClient.resetQueries({ queryKey: quieted });
  }, [thread, rows, checkQuiet, queryClient]);

  // VoiceOver reads a reply out when it arrives, or on coming back to this tab.
  const lastSeen = useRef<ThreadItem[]>([]);
  useEffect(() => {
    if (!thread || !focused) return;
    const arrived = arrivals(lastSeen.current, thread);
    lastSeen.current = thread;
    for (const item of arrived) {
      const spoken = item.kind === 'reply' ? `Coach: ${item.text}` : failedText(item.stuck);
      AccessibilityInfo.announceForAccessibilityWithOptions(spoken, { queue: true });
    }
  }, [thread, focused]);

  const list = useRef<FlatListInstance>(null);
  const [text, setText] = useState('');
  // A question another screen suggests, such as the weekly review: put in the field to send or change, never sent
  // for you. A draft already there stays.
  const { draft } = useLocalSearchParams<{ draft?: string }>();
  useEffect(() => {
    if (!draft) return;
    setText((current) => (current.trim() === '' ? draft : current));
    router.setParams({ draft: '' });
  }, [draft]);
  // The last message sent that has not been accepted.
  const attempt = useRef<OutgoingMessage | null>(null);
  // Set synchronously on tap, so a quick double tap sends once.
  const asking = useRef(false);

  const ask = useMutation({
    mutationFn: askCoach,
    onSettled: () => {
      asking.current = false;
    },
  });
  const { clear, confirmClear } = useClearChat();

  /** The server has the message: show it, and leave only what was typed since in the field. */
  async function accepted(message: OutgoingMessage) {
    attempt.current = null;
    setText((current) => textAfterSend(current, message.text));
    // A read still under way would bring back the list without it.
    await queryClient.cancelQueries({ queryKey });
    queryClient.setQueryData<CoachMessage[]>(queryKey, (current) => current && withSent(current, message, new Date()));
    list.current?.scrollToOffset({ offset: 0 });
    void queryClient.invalidateQueries({ queryKey });
  }

  function send(typed: string) {
    const sendable = sendableText(typed, { thread, busy: ask.isPending || clear.isPending });
    if (sendable === null || asking.current) return;
    asking.current = true;
    clear.reset();
    const message = attemptFor(attempt.current, sendable, newMessageId);
    attempt.current = message;
    ask.mutate(message, {
      onSuccess: () => void accepted(message),
      // The answer can be lost after the message was saved: then it is in the list, and was sent after all.
      onError: async () => {
        const { data } = await messages.refetch();
        if (asking.current || attempt.current?.id !== message.id || !data?.some((row) => row.id === message.id)) return;
        ask.reset();
        void accepted(message);
      },
    });
  }

  function askAgain(message: OutgoingMessage) {
    if (asking.current || clear.isPending) return;
    asking.current = true;
    clear.reset();
    ask.mutate(message, { onSettled: () => void queryClient.invalidateQueries({ queryKey }) });
  }

  function sendStarter(question: string) {
    // In the field until it is accepted, like anything else you send. A draft already there stays.
    if (text.trim() === '') setText(question);
    send(question);
  }

  function clearChat() {
    confirmClear({
      onConfirm: () => ask.reset(),
      onCleared: () => {
        attempt.current = null;
      },
    });
  }

  function openMenu() {
    Alert.alert('Coach', undefined, [
      { text: 'Clear chat', style: 'destructive', onPress: clearChat },
      { text: 'Cancel', style: 'cancel' },
    ]);
  }

  const busy = ask.isPending || clear.isPending || (thread !== undefined && isWaiting(thread));
  const failure = ask.error ?? clear.error;

  return (
    <>
      <Header divided={thread !== undefined && thread.length > 0}>
        <IconButton
          icon={{ ios: 'ellipsis', android: 'more_horiz', web: 'more_horiz' }}
          label="More for this chat"
          disabled={busy || !thread || thread.length === 0}
          onPress={openMenu}
        />
      </Header>
      {/* The keyboard covers the tab bar and the workout bar, so the room kept for them is taken off its height:
          the field ends just above the bars when it is closed, and just above the keyboard when it is open. */}
      <KeyboardAvoidingView behavior="padding" keyboardVerticalOffset={Spacing.two - bottom} style={styles.container}>
        <View style={[styles.container, { paddingBottom: bottom }]}>
          {thread ? (
            <MessageList ref={list} thread={thread} busy={busy} onStarter={sendStarter} onRetry={askAgain} />
          ) : (
            <View style={[styles.container, styles.content]}>
              <LoadState error={messages.error} onRetry={() => void messages.refetch()} />
            </View>
          )}
          {failure ? (
            <ThemedText type="small" themeColor="danger" style={styles.failure}>
              {failure.message}
            </ThemedText>
          ) : null}
          <Composer
            text={text}
            onChangeText={setText}
            canSend={sendableText(text, { thread, busy }) !== null}
            sending={ask.isPending}
            onSend={() => send(text)}
          />
        </View>
      </KeyboardAvoidingView>
    </>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { paddingHorizontal: Spacing.four, paddingTop: Spacing.four, paddingBottom: Spacing.two },
  titleRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  content: { paddingHorizontal: Spacing.four, paddingTop: Spacing.three, gap: Spacing.three },
  failure: { paddingHorizontal: Spacing.four, paddingTop: Spacing.two },
});
