import { REST_STEP_SECONDS, restSecondsLeft, type WorkoutAction, type WorkoutState } from '@hh/shared';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Vibration, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';

/** The current time, updated every second. */
export function useNow(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);
  return now;
}

/** "1:45". */
export const restClock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

/** A rest that ran out this recently still gets its alert, covering the moment one timer unmounts and the next mounts. */
const LATE_ALERT_MS = 3000;

/**
 * The rest end that has already been handled. Module-wide, so the workout screen and the bar, which swap as you
 * move between them, never both vibrate for one rest, and a rest ending between them is not missed.
 */
let handledRestEnd: string | null = null;

/**
 * Seconds of rest left at `now`, or null. Vibrates once when the rest runs out, whichever timer is on screen.
 * A rest that ended long ago, such as while the app was closed, is not announced. Skip clears the rest, so it is not either.
 */
export function useRestSecondsLeft(workout: WorkoutState, now: Date): number | null {
  const left = restSecondsLeft(workout, now);
  const endsAt = workout.rest?.endsAt ?? null;
  useEffect(() => {
    if (left !== null || endsAt === null || handledRestEnd === endsAt) return;
    handledRestEnd = endsAt;
    if (now.getTime() - new Date(endsAt).getTime() <= LATE_ALERT_MS) Vibration.vibrate(400);
  }, [left, endsAt, now]);
  return left;
}

type Props = { state: WorkoutState; dispatch: (action: WorkoutAction) => void };

/** The rest countdown with −15, +15 and Skip. Hidden when there is no rest. */
export function RestTimer({ state, dispatch }: Props) {
  const now = useNow();
  const left = useRestSecondsLeft(state, now);
  if (left === null) return null;

  const adjust = (deltaSeconds: number) => dispatch({ type: 'restAdjust', deltaSeconds, now: new Date().toISOString() });

  return (
    <ThemedView type="accent" style={styles.bar}>
      <ThemedText type="smallBold" themeColor="onAccent" style={styles.label}>
        Rest {restClock(left)}
      </ThemedText>
      <View style={styles.actions}>
        <Action label={`−${REST_STEP_SECONDS}`} spoken={`${REST_STEP_SECONDS} seconds less`} onPress={() => adjust(-REST_STEP_SECONDS)} />
        <Action label={`+${REST_STEP_SECONDS}`} spoken={`${REST_STEP_SECONDS} seconds more`} onPress={() => adjust(REST_STEP_SECONDS)} />
        <Action label="Skip" spoken="Skip rest" onPress={() => dispatch({ type: 'restSkip' })} />
      </View>
    </ThemedView>
  );
}

function Action({ label, spoken, onPress }: { label: string; spoken: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={spoken} hitSlop={Spacing.one} onPress={onPress} style={styles.action}>
      <ThemedText type="smallBold" themeColor="onAccent">
        {label}
      </ThemedText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    marginHorizontal: Spacing.four,
    marginBottom: Spacing.two,
    paddingVertical: Spacing.two,
    paddingHorizontal: Spacing.three,
    borderRadius: Spacing.three,
  },
  label: { flex: 1, fontSize: 18, fontVariant: ['tabular-nums'] },
  actions: { flexDirection: 'row', gap: Spacing.one },
  action: { paddingVertical: Spacing.two, paddingHorizontal: Spacing.three },
});
