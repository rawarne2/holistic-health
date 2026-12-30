import { router, type Href } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import type { StartStep } from '@/lib/getting-started-logic';

const STEPS: Record<StartStep['step'], { title: string; what: string; href: Href }> = {
  targets: {
    title: 'Set your daily targets',
    what: 'Calories, protein, carbs and fat to see your day next to.',
    href: '/targets',
  },
  plan: {
    title: 'Plan your week',
    what: 'Pick your training days, and Today shows what is planned.',
    href: '/weekly-plan',
  },
  coach: {
    title: 'Meet the coach',
    what: 'Ask an AI about the food and training you log.',
    href: '/coach',
  },
};

type Props = {
  steps: StartStep[];
  /** Not now: puts the card away for good. */
  onPutAway: () => void;
};

/** For a new account: the way to what is worth setting up. Last on Today, and quieter than logging something. */
export function GettingStartedCard({ steps, onPutAway }: Props) {
  return (
    <ThemedView type="backgroundElement" style={styles.card}>
      <View style={styles.titleRow}>
        <ThemedText type="heading">Getting started</ThemedText>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Not now"
          accessibilityHint="Puts Getting started away"
          hitSlop={Spacing.two}
          onPress={onPutAway}>
          <ThemedText type="linkPrimary">Not now</ThemedText>
        </Pressable>
      </View>
      <ThemedText type="small" themeColor="textSecondary">
        All optional, in any order.
      </ThemedText>
      {steps.map((step) => (
        <StepRow key={step.step} {...step} />
      ))}
    </ThemedView>
  );
}

function StepRow({ step, done }: StartStep) {
  const theme = useTheme();
  const { title, what, href } = STEPS[step];
  if (done) {
    return (
      <View accessible accessibilityLabel={`${title}, done`} style={[styles.row, { borderTopColor: theme.separator }]}>
        <ThemedText themeColor="textSecondary" style={styles.text}>
          {title}
        </ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          Done
        </ThemedText>
        <SymbolView
          name={{ ios: 'checkmark', android: 'check', web: 'check' }}
          size={14}
          weight="semibold"
          tintColor={theme.textSecondary}
        />
      </View>
    );
  }
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityHint={what}
      // Not push: a quick double tap would open it twice.
      onPress={() => router.navigate(href)}
      style={({ pressed }) => [styles.row, { borderTopColor: theme.separator }, pressed ? styles.pressed : null]}>
      <View style={styles.text}>
        <ThemedText>{title}</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          {what}
        </ThemedText>
      </View>
      <SymbolView
        name={{ ios: 'chevron.right', android: 'chevron_right', web: 'chevron_right' }}
        size={14}
        weight="semibold"
        tintColor={theme.textSecondary}
      />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { paddingHorizontal: Spacing.three, paddingTop: Spacing.three, paddingBottom: Spacing.one, borderRadius: Radius.card },
  // Wraps, so a large text size puts Not now under the title.
  titleRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: Spacing.two },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    minHeight: 44,
    paddingVertical: Spacing.two,
    marginTop: Spacing.two,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  text: { flex: 1 },
  pressed: { opacity: 0.6 },
});
