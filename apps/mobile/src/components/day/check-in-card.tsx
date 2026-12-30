import { checkInFor, nextSession, type CheckIn } from '@hh/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/button';
import { IconButton } from '@/components/icon-button';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Radius, Spacing } from '@/constants/theme';
import { useAddFoodTo } from '@/hooks/use-add-food-to';
import { answerCheckIn, checkInQuery, checkInsOnQuery, saveCheckIn, type CheckInAnswer } from '@/lib/check-ins';
import { dayFromKey, dayName } from '@/lib/day';
import { loggedForPlan, planQuery } from '@/lib/plan';
import type { LoggedWorkout } from '@/lib/workouts';

const NOTHING_ALL_DAY =
  "Thanks for telling me. If that was a planned fast and you feel good, that's fine. If it wasn't planned, or you feel weak or unwell, have something easy to eat. If it keeps happening, a doctor can help.";

type Props = {
  /** Today, "YYYY-MM-DD". Give the component this as its `key` too. */
  today: string;
  /** Today's workouts, to name the next session. */
  logged: LoggedWorkout[];
};

/**
 * "Anything to log for food or training?", at most once a day, naming only the part that looks open. The rules are
 * `checkInFor` in @hh/shared. An answer is only remembered: it never changes the plan or the targets.
 */
export function CheckInCard({ today, logged }: Props) {
  const queryClient = useQueryClient();
  const addFoodTo = useAddFoodTo();
  const on = useQuery(checkInsOnQuery);
  const plan = useQuery(planQuery);
  const state = useQuery({ ...checkInQuery(today), enabled: on.data === true });
  const refresh = () => queryClient.invalidateQueries({ queryKey: checkInQuery(today).queryKey });
  /** What to say after an answer, instead of the question. */
  const [thanks, setThanks] = useState<string | null>(null);

  // A workout saved or deleted meanwhile can close or reopen the training part.
  const workouts = logged.map((workout) => workout.id).join();
  useEffect(() => {
    void queryClient.invalidateQueries({ queryKey: ['meals', 'check-in', today] });
  }, [queryClient, today, workouts]);

  const asked: CheckIn | null =
    on.data && plan.data && state.data ? checkInFor({ today, hour: new Date().getHours(), plan: plan.data, ...state.data }) : null;

  // Saved before it shows, so it counts as today's one question even if the app is closed now.
  const save = useMutation({ mutationFn: saveCheckIn, onSettled: refresh });
  const saving = useRef(false);
  const isNew = asked?.isNew === true;
  useEffect(() => {
    if (!isNew || !asked || saving.current) return;
    saving.current = true;
    save.mutate({ asked_on: today, day: asked.day, asks_food: asked.food, asks_training: asked.sessions.length > 0 });
    // Once for each time the app opens on this day: a failed save asks again next time.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isNew]);

  const answer = useMutation({ mutationFn: (given: CheckInAnswer) => answerCheckIn(today, given), onSettled: refresh });
  const close = () => {
    setThanks(null);
    if (asked) answer.mutate({ dismissed_at: new Date().toISOString() });
  };

  if (!thanks && (!asked || asked.isNew)) return null;

  const date = asked ? dayFromKey(asked.day) : null;
  const isToday = asked?.day === today;
  const food = asked?.food === true;
  const sessions = asked?.sessions ?? [];
  const parts = [food ? 'food' : null, sessions.length > 0 ? 'training' : null].filter(Boolean).join(' or ');

  function nothingToAdd() {
    if (asked?.noFoodAtAll) setThanks(NOTHING_ALL_DAY);
    answer.mutate({ food_answer: 'nothing_to_add' });
  }
  function notThisTime() {
    const next = plan.data ? nextSession(plan.data, today, logged.map(loggedForPlan)) : null;
    const when = next && (next.day === today ? 'today' : `on ${dayName(dayFromKey(next.day))}`);
    setThanks(`That's fine. Your plan stays as it is.${next ? ` Next up: ${next.session.name} ${when}.` : ''}`);
    answer.mutate({ training_answer: 'not_this_time' });
  }
  function stillPlanned() {
    setThanks("Sounds good. Log it whenever you've done it.");
    answer.mutate({ training_answer: 'still_planned' });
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
      {thanks ? <ThemedText accessibilityLiveRegion="polite">{thanks}</ThemedText> : null}

      {food && date ? (
        <View style={styles.part}>
          <ThemedText>
            {asked?.noFoodAtAll ? 'There are no food entries. ' : 'There are no food entries after 2 PM. '}
            Add what you&apos;d like in your log, or leave it as it is.
          </ThemedText>
          <View style={styles.pair}>
            <View style={styles.grow}>
              <Button label="Log food" onPress={() => (isToday ? router.navigate('/food') : addFoodTo(date))} />
            </View>
            <View style={styles.grow}>
              <Button label="Nothing to add" kind="secondary" disabled={answer.isPending} onPress={nothingToAdd} />
            </View>
          </View>
        </View>
      ) : null}

      {sessions.length > 0 && asked ? (
        <View style={styles.part}>
          <ThemedText>{`${sessions.map((s) => s.session.name).join(' and ')} ${sessions.length === 1 ? 'was' : 'were'} planned.`}</ThemedText>
          <Button label="Log workout" onPress={() => router.push({ pathname: '/workout-edit', params: { date: asked.day } })} />
          <View style={styles.pair}>
            <View style={styles.grow}>
              <Button label="Still planned" kind="secondary" disabled={answer.isPending} onPress={stillPlanned} />
            </View>
            <View style={styles.grow}>
              <Button label="Not this time" kind="secondary" disabled={answer.isPending} onPress={notThisTime} />
            </View>
          </View>
        </View>
      ) : null}
      {answer.error ? <ThemedText themeColor="danger">{answer.error.message}</ThemedText> : null}
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  card: { padding: Spacing.three, borderRadius: Radius.card, gap: Spacing.two },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  grow: { flex: 1 },
  part: { gap: Spacing.two, paddingTop: Spacing.one },
  pair: { flexDirection: 'row', gap: Spacing.two },
});
