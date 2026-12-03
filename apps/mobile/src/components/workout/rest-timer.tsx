import { REST_STEP_SECONDS, restSecondsLeft, type WorkoutAction, type WorkoutState } from '@hh/shared';
import { useEffect, useRef, useState } from 'react';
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

/**
 * Seconds of rest left at `now`, or null. Vibrates once when a rest this component saw counting down runs out,
 * but not when it is skipped or shortened to nothing, nor for one that ran out while the app was closed.
 */
export function useRestSecondsLeft(workout: WorkoutState, now: Date): number | null {
  const left = restSecondsLeft(workout, now);
  const endsAt = workout.rest?.endsAt ?? null;
  const countingTo = useRef<string | null>(null);
  useEffect(() => {
    if (left !== null) {
      countingTo.current = endsAt;
      return;
    }
    if (endsAt !== null && countingTo.current === endsAt) Vibration.vibrate(400);
    countingTo.current = null;
  }, [left, endsAt]);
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
