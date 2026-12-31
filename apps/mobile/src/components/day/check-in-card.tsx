import { checkInFor, LATE_ENTRY_HOUR, nextSession, type CheckIn, type Run } from '@hh/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useIsFocused } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/button';
import { ButtonRow } from '@/components/button-row';
import { IconButton } from '@/components/icon-button';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Radius, Spacing } from '@/constants/theme';
import { useAddFoodTo } from '@/hooks/use-add-food-to';
import { useNow } from '@/hooks/use-now';
import { answerCheckIn, checkInQuery, checkInsOnQuery, saveCheckIn, type CheckInAnswer } from '@/lib/check-ins';
import { dayFromKey, dayKey, dayName } from '@/lib/day';
import { planQuery } from '@/lib/plan';
import { loggedOnDay } from '@/lib/plan-logic';
import type { LoggedWorkout } from '@/lib/workouts';

const NOTHING_ALL_DAY =
  "Thanks for telling me. If that was a planned fast and you feel good, that's fine. If it wasn't planned, or you feel weak or unwell, have something easy to eat. If it keeps happening, a doctor can help.";

/** What to say after an answer. `aboutFood` is kept back in the quiet hours after an eating concern. */
type Thanks = { text: string; aboutFood: boolean };

type Props = {
  /** Today, "YYYY-MM-DD". Give the component this as its `key` too. */
  today: string;
  /** Today's workouts and runs, to name the next session. */
  workouts: LoggedWorkout[];
  runs: Run[];
  /** Told whether there is something to show, so Today can put less beside it. */
  onShown?: (shown: boolean) => void;
};

/**
 * "Anything to log for food or training?", at most once a day, naming only the part that looks open. The rules are
 * `checkInFor` in @hh/shared. An answer is only remembered: it never changes the plan or the targets.
 */
export function CheckInCard({ today, workouts, runs, onShown }: Props) {
  const queryClient = useQueryClient();
  const focused = useIsFocused();
  const now = useNow();
  const addFoodTo = useAddFoodTo();
  const on = useQuery(checkInsOnQuery);
  const plan = useQuery(planQuery);
  const state = useQuery({ ...checkInQuery(today), enabled: on.data === true });
  const refresh = () => queryClient.invalidateQueries({ queryKey: checkInQuery(today).queryKey });
  /** What to say after an answer, instead of the question. */
  const [thanks, setThanks] = useState<Thanks | null>(null);

  // A workout or run saved or deleted meanwhile can close or reopen the training part. One saved for yesterday is not
  // among these, so look again on every return to this screen too.
  const logged = [...workouts, ...runs].map(({ id }) => id).join();
  useEffect(() => {
    if (!focused) return;
    void queryClient.invalidateQueries({ queryKey: ['meals', 'check-in', today] });
  }, [queryClient, today, logged, focused]);

  // Past midnight `today` is over until the screen moves on to the new day: nothing is asked for it any more.
  const asked: CheckIn | null =
    on.data && plan.data && state.data && dayKey(now) === today
      ? checkInFor({ today, hour: now.getHours(), plan: plan.data, ...state.data })
      : null;

  // Saved before it shows, so it counts as today's one question even if the app is closed now. Only while this screen
  // is in front: a question nobody could see would use up the day's.
  const saving = useRef(false);
  const save = useMutation({
    mutationFn: saveCheckIn,
    // Not saved, so not asked: the next return to this screen tries again.
    onError: () => {
      saving.current = false;
    },
    onSettled: refresh,
  });
  const isNew = asked?.isNew === true;
  useEffect(() => {
    if (!isNew || !focused || !asked || saving.current) return;
    saving.current = true;
    save.mutate({ asked_on: today, day: asked.day, asks_food: asked.food, asks_training: asked.sessions.length > 0 });
    // Not on every change to `asked`: what was open when it was asked is what is saved.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isNew, focused]);

  const answer = useMutation({
    mutationFn: ({ given }: { given: CheckInAnswer; thanks?: Thanks }) => answerCheckIn(today, given),
    onSuccess: (_, answered) => {
      if (answered.thanks) setThanks(answered.thanks);
    },
    onSettled: refresh,
  });
  const close = () => {
    setThanks(null);
    if (asked) answer.mutate({ given: { dismissed_at: new Date().toISOString() } });
  };

  const said = on.data && thanks && (!thanks.aboutFood || state.data?.quiet === false) ? thanks.text : null;
  const shown = said !== null || (asked !== null && !asked.isNew);
  useEffect(() => {
    onShown?.(shown);
    return () => onShown?.(false);
  }, [shown, onShown]);
  if (!shown) return null;

  const date = asked ? dayFromKey(asked.day) : null;
  const isToday = asked?.day === today;
  const food = asked?.food === true;
  const sessions = asked?.sessions ?? [];
  const plannedRun = sessions.find(({ session }) => session.kind === 'run');
  const parts = [food ? 'food' : null, sessions.length > 0 ? 'training' : null].filter(Boolean).join(' or ');

  function nothingToAdd() {
    const thanks = asked?.noFoodAtAll ? { text: NOTHING_ALL_DAY, aboutFood: true } : undefined;
    answer.mutate({ given: { food_answer: 'nothing_to_add' }, thanks });
  }
  function notThisTime() {
    const next = plan.data ? nextSession(plan.data, today, loggedOnDay(workouts, runs)) : null;
    const when = next && (next.day === today ? 'today' : `on ${dayName(dayFromKey(next.day))}`);
    const text = `That's fine. Your plan stays as it is.${next ? ` Next up: ${next.session.name} ${when}.` : ''}`;
    answer.mutate({ given: { training_answer: 'not_this_time' }, thanks: { text, aboutFood: false } });
  }
  function stillPlanned() {
    const text = "Sounds good. Log it whenever you've done it.";
    answer.mutate({ given: { training_answer: 'still_planned' }, thanks: { text, aboutFood: false } });
  }

  return (
    <ThemedView type="backgroundElement" style={styles.card}>
      <View style={styles.titleRow}>
        <ThemedText type="heading" style={styles.grow}>
          {asked ? `Anything to log for ${parts}?` : 'Thanks'}
        </ThemedText>
        <IconButton icon="xmark" label="Close this question" onPress={close} />
      </View>
      {date ? <ThemedText type="small" themeColor="textSecondary">{isToday ? 'Today so far' : `Yesterday, ${dayName(date)}`}</ThemedText> : null}
      {said ? <ThemedText accessibilityLiveRegion="polite">{said}</ThemedText> : null}

      {food && date ? (
        <View style={styles.part}>
          <ThemedText>
            {asked?.noFoodAtAll ? 'There are no food entries. ' : 'There are no food entries after 2 PM. '}
            Add what you&apos;d like in your log, or leave it as it is.
          </ThemedText>
          <ButtonRow>
            <Button label="Log food" onPress={() => (isToday ? router.navigate('/food') : addFoodTo(date, { hour: LATE_ENTRY_HOUR }))} />
            <Button label="Nothing to add" kind="secondary" disabled={answer.isPending} onPress={nothingToAdd} />
          </ButtonRow>
        </View>
      ) : null}

      {sessions.length > 0 && asked ? (
        <View style={styles.part}>
          <ThemedText>{`${sessions.map((s) => s.session.name).join(' and ')} ${sessions.length === 1 ? 'was' : 'were'} planned.`}</ThemedText>
          {sessions.some(({ session }) => session.kind !== 'run') ? (
            <Button label="Log workout" onPress={() => router.push({ pathname: '/workout-edit', params: { date: asked.day } })} />
          ) : null}
          {plannedRun ? (
            <Button
              label="Log run"
              onPress={() => router.push({ pathname: '/run-edit', params: { date: asked.day, plannedKey: plannedRun.session.key } })}
            />
          ) : null}
          <ButtonRow>
            <Button label="Still planned" kind="secondary" disabled={answer.isPending} onPress={stillPlanned} />
            <Button label="Not this time" kind="secondary" disabled={answer.isPending} onPress={notThisTime} />
          </ButtonRow>
        </View>
      ) : null}
      {answer.error ? <ThemedText themeColor="danger">{answer.error.message}</ThemedText> : null}
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  card: { padding: Spacing.three, borderRadius: Radius.card, gap: Spacing.two },
  titleRow: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.two },
  grow: { flex: 1 },
  part: { gap: Spacing.two, paddingTop: Spacing.one },
});
