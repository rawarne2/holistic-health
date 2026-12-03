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

/*
 * Module-wide, so they outlive the workout screen and the bar, which swap as you move between them, and reset
 * only when the app process starts.
 * - countedDown: the rest end some timer has seen with time still left.
 * - alerted: the rest end that has already vibrated, or that the person ended with −15 or Skip.
 * - adjustedAt: when −15 or +15 was last tapped, in ms. A deadline it left after that moment was counting
 *   down at the tap, even if it runs out before any timer's effect sees it.
 */
let countedDown: string | null = null;
let alerted: string | null = null;
let adjustedAt: number | null = null;

/**
 * Seconds of rest left at `now`, or null. Vibrates once when a rest that was seen counting down in this app
 * session has run out, whichever timer is on screen then, even one mounted after the deadline passed. A deadline
 * restored already past (a fresh launch), a skipped rest, or one shortened to nothing is not announced.
 */
export function useRestSecondsLeft(workout: WorkoutState, now: Date): number | null {
  const left = restSecondsLeft(workout, now);
  const endsAt = workout.rest?.endsAt ?? null;
  useEffect(() => {
    if (endsAt === null) return;
    const end = new Date(endsAt).getTime();
    // The real clock, not the cached `now`: −15 can move the deadline to a moment after the last tick. −15 that
    // ends the rest sets the deadline to the tap itself, so it is never counted and stays silent.
    if (end > Date.now()) {
      countedDown = endsAt;
      return;
    }
    if (adjustedAt !== null && end > adjustedAt) countedDown = endsAt;
    if (left !== null || countedDown !== endsAt || alerted === endsAt) return;
    alerted = endsAt;
    Vibration.vibrate(400);
  }, [left, endsAt]);
  return left;
}

type Props = { state: WorkoutState; dispatch: (action: WorkoutAction) => void };

/** The rest countdown with −15, +15 and Skip. Hidden when there is no rest. */
export function RestTimer({ state, dispatch }: Props) {
  const now = useNow();
  const left = useRestSecondsLeft(state, now);
  if (left === null) return null;

  const endsAt = state.rest?.endsAt ?? null;

  const adjust = (deltaSeconds: number) => {
    const tap = new Date();
    adjustedAt = tap.getTime();
    const current = endsAt ? new Date(endsAt).getTime() : tap.getTime();
    // No time left: the reducer clamps the deadline to the tap, which can equal the current deadline, so mark
    // that deadline handled instead of relying on it changing.
    if (Math.max(tap.getTime(), current) + deltaSeconds * 1000 <= tap.getTime()) alerted = tap.toISOString();
    dispatch({ type: 'restAdjust', deltaSeconds, now: tap.toISOString() });
  };

  const skip = () => {
    alerted = endsAt;
    dispatch({ type: 'restSkip' });
  };

  return (
    <ThemedView type="accent" style={styles.bar}>
      <ThemedText type="smallBold" themeColor="onAccent" style={styles.label}>
        Rest {restClock(left)}
      </ThemedText>
      <View style={styles.actions}>
        <Action label={`−${REST_STEP_SECONDS}`} spoken={`${REST_STEP_SECONDS} seconds less`} onPress={() => adjust(-REST_STEP_SECONDS)} />
        <Action label={`+${REST_STEP_SECONDS}`} spoken={`${REST_STEP_SECONDS} seconds more`} onPress={() => adjust(REST_STEP_SECONDS)} />
        <Action label="Skip" spoken="Skip rest" onPress={skip} />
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
