import { addDaysToKey, distanceText, sessionSummary, type DistanceUnit, type PlanWeek } from '@hh/shared';
import { router } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { Pressable, StyleSheet, View } from 'react-native';

import { effortText } from '@/components/day/session-notes';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { dayFromKey, dayName } from '@/lib/day';
import { weekTitle } from '@/lib/review-text';

type Props = {
  week: PlanWeek;
  today: string;
  unit: DistanceUnit;
  /** Meters logged in the week so far, or null while that is not known. */
  logged: number | null;
  open: boolean;
  onToggle: () => void;
};

/** "12 of 22 mi" for a week that has begun, "24 mi" for one to come. Only numbers: more or less is neither good nor bad. */
export function weekMiles(week: PlanWeek, today: string, logged: number | null, unit: DistanceUnit): string {
  const begun = week.days[0].day <= today;
  const planned = week.planned_m > 0 ? distanceText(week.planned_m, unit) : '';
  if (!begun || logged === null) return planned;
  if (!planned) return logged > 0 ? distanceText(logged, unit) : '';
  return `${distanceText(logged, unit).replace(` ${unit}`, '')} of ${planned}`;
}

/** One week of a dated plan: a line that opens to its days. Today and the days to come open to be edited. */
export function WeekCard({ week, today, unit, logged, open, onToggle }: Props) {
  const theme = useTheme();
  const isNow = week.start <= today && today <= addDaysToKey(week.start, 6);
  const title = isNow ? 'This week' : weekTitle(week.start, addDaysToKey(week.start, 6));
  const miles = weekMiles(week, today, logged, unit);
  return (
    <ThemedView type="backgroundElement" style={styles.card}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={[title, miles].filter(Boolean).join(', ')}
        accessibilityState={{ expanded: open }}
        accessibilityHint={open ? 'Hides its days' : 'Shows its days'}
        onPress={onToggle}
        style={({ pressed }) => [styles.title, pressed ? styles.pressed : null]}>
        <View style={styles.titleText}>
          <ThemedText type={isNow ? 'heading' : 'smallBold'}>{title}</ThemedText>
          {miles ? (
            <ThemedText type="small" themeColor="textSecondary">
              {miles}
            </ThemedText>
          ) : null}
        </View>
        <SymbolView
          name={open ? { ios: 'chevron.up', android: 'expand_less', web: 'expand_less' } : { ios: 'chevron.down', android: 'expand_more', web: 'expand_more' }}
          size={14}
          weight="semibold"
          tintColor={theme.textSecondary}
        />
      </Pressable>
      {open
        ? week.days.map(({ day, sessions, away }) => {
            const name = dayFromKey(day).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
            const lines = sessions.map(({ session }) =>
              [session.kind === 'rest' ? 'Rest day' : sessionSummary(session), session.extras ? effortText(session.extras) : ''].filter(Boolean).join(' · '),
            );
            // The day's editor has these too, so the row says where they went.
            const gone = away.map(({ session, movedTo }) => `${session.name} ${movedTo ? `moved to ${dayName(dayFromKey(movedTo))}` : 'skipped'}`);
            const shown = lines.length + gone.length > 0 ? [...lines, ...gone] : ['Nothing planned'];
            const title = day === today ? `${name} · Today` : name;
            const content = (
              <>
                <ThemedText type="smallBold" themeColor={day === today ? 'accent' : undefined}>
                  {title}
                </ThemedText>
                {shown.map((line, index) => (
                  <ThemedText key={index} type="small" themeColor="textSecondary">
                    {line}
                  </ThemedText>
                ))}
              </>
            );
            const border = { borderTopColor: theme.separator };
            // A past day keeps what was planned, so there is nothing to open.
            return day < today ? (
              <View key={day} accessible style={[styles.day, border]}>
                {content}
              </View>
            ) : (
              <Pressable
                key={day}
                accessibilityRole="button"
                accessibilityLabel={[title, ...shown].join(', ')}
                accessibilityHint="Opens this day to edit it"
                onPress={() => router.navigate({ pathname: '/plan-day', params: { date: day } })}
                style={({ pressed }) => [styles.day, border, pressed ? styles.pressed : null]}>
                {content}
              </Pressable>
            );
          })
        : null}
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: Radius.card, paddingHorizontal: Spacing.three },
  title: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, minHeight: 52, paddingVertical: Spacing.two },
  // Wraps, so large text puts the miles under the dates.
  titleText: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: Spacing.two },
  day: { borderTopWidth: StyleSheet.hairlineWidth, minHeight: 44, paddingVertical: Spacing.two, gap: Spacing.half },
  pressed: { opacity: 0.5 },
});
