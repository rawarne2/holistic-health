import { progress, type Nutrients, type TargetNumbers } from '@hh/shared';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { NotInQuietHours } from '@/components/review/not-in-quiet-hours';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Radius, Spacing } from '@/constants/theme';
import { useLargeText } from '@/hooks/use-large-text';
import { useTheme } from '@/hooks/use-theme';
import { grouped, leftText, totalsLabel } from '@/lib/target-text';

type Props = {
  totals: Nutrients;
  /** The targets for the day shown, or null for plain totals. */
  target: TargetNumbers | null;
  /** Shows a "Set daily targets" link when there is no target, except in the quiet hours. */
  onSetTargets?: () => void;
  /** Shown last in the card, such as the link to the day's vitamins and minerals. */
  children?: ReactNode;
};

/** A day's calories and macros, against its targets when it has them. */
export function TotalsCard({ totals, target, onSetTargets, children }: Props) {
  const theme = useTheme();
  const largeText = useLargeText();
  return (
    <ThemedView type="backgroundElement" style={styles.card}>
      {/* VoiceOver reads the numbers as one element. The link stays outside it, or VoiceOver could not reach it. */}
      <View style={styles.numbers} accessible accessibilityLabel={totalsLabel(totals, target)}>
        {target ? (
          <View style={styles.calories}>
            <View style={[styles.kcalLine, styles.kcalLineWrap]}>
              {/* One line, smaller when it must be: a number broken in two reads as two numbers. */}
              <ThemedText type="title" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.5} style={styles.kcal}>
                {grouped(totals.kcal)}
              </ThemedText>
              <ThemedText themeColor="textSecondary">of {grouped(target.kcal)} kcal</ThemedText>
            </View>
            <Bar eaten={totals.kcal} target={target.kcal} height={8} />
            <ThemedText themeColor="textSecondary" style={styles.left}>
              {leftText(totals.kcal, target.kcal)}
            </ThemedText>
          </View>
        ) : (
          <View style={styles.kcalLine}>
            <ThemedText type="title">{grouped(totals.kcal)}</ThemedText>
            <ThemedText themeColor="textSecondary">kcal eaten</ThemedText>
          </View>
        )}
        <View style={[styles.macros, target && styles.macrosWithBars, largeText && styles.macrosStacked, { borderTopColor: theme.separator }]}>
          <Macro label="Protein" grams={totals.protein_g} target={target?.protein_g} />
          <Macro label="Carbs" grams={totals.carbs_g} target={target?.carbs_g} />
          <Macro label="Fat" grams={totals.fat_g} target={target?.fat_g} />
        </View>
      </View>
      {!target && onSetTargets ? (
        <NotInQuietHours>
          <Pressable accessibilityRole="button" onPress={onSetTargets} hitSlop={Spacing.two} style={styles.link}>
            <ThemedText type="linkPrimary">Set daily targets</ThemedText>
          </Pressable>
        </NotInQuietHours>
      ) : null}
      {children}
    </ThemedView>
  );
}

/** One macro: grams over its name, or grams of its target over a bar over its name. A row of its own at large text. */
function Macro({ label, grams, target }: { label: string; grams: number; target?: number }) {
  const largeText = useLargeText();
  if (largeText) {
    const amount = target === undefined ? `${Math.round(grams)} g` : `${grouped(grams)} / ${grouped(target)} g`;
    return (
      <View style={styles.macroRow}>
        <View style={styles.macroRowText}>
          <ThemedText themeColor="textSecondary">{label}</ThemedText>
          <ThemedText type="smallBold" style={styles.macroValue}>
            {amount}
          </ThemedText>
        </View>
        {target === undefined ? null : <Bar eaten={grams} target={target} height={4} />}
      </View>
    );
  }
  return (
    <View style={[styles.macro, target !== undefined && styles.macroWithBar]}>
      {target === undefined ? (
        <ThemedText type="smallBold" style={styles.macroValue}>
          {Math.round(grams)} g
        </ThemedText>
      ) : (
        <>
          {/* Three of these share a narrow row, so a long pair shrinks instead of being cut off. */}
          <ThemedText
            type="smallBold"
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.6}
            style={styles.macroOfTarget}>
            {grouped(grams)} / {grouped(target)} g
          </ThemedText>
          <Bar eaten={grams} target={target} height={4} />
        </>
      )}
      <ThemedText type="small" themeColor="textSecondary">
        {label}
      </ThemedText>
    </View>
  );
}

/** How much of a target is eaten. Full at the target, and no different past it. */
export function Bar({ eaten, target, height }: { eaten: number; target: number; height: number }) {
  return (
    <ThemedView type="backgroundSelected" style={[styles.bar, { height }]}>
      <ThemedView type="accent" style={[styles.barFill, { width: `${progress(eaten, target).fraction * 100}%` }]} />
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  card: { padding: Spacing.three, borderRadius: Radius.card, gap: Spacing.three },
  numbers: { gap: Spacing.three },
  calories: { gap: Spacing.two },
  kcalLine: { flexDirection: 'row', alignItems: 'baseline', gap: Spacing.two },
  // Two five-digit numbers barely fit a narrow phone: "of 10,000 kcal" drops to its own line when they don't.
  kcalLineWrap: { flexWrap: 'wrap', rowGap: 0 },
  kcal: { flexShrink: 1 },
  left: { fontVariant: ['tabular-nums'] },
  macros: { flexDirection: 'row', borderTopWidth: StyleSheet.hairlineWidth, paddingTop: Spacing.three },
  macrosWithBars: { gap: Spacing.three },
  macro: { flex: 1, gap: Spacing.half },
  macrosStacked: { flexDirection: 'column', gap: Spacing.two },
  macroRow: { gap: Spacing.one },
  macroRowText: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', justifyContent: 'space-between', columnGap: Spacing.two },
  macroWithBar: { gap: Spacing.one },
  macroValue: { fontSize: 17, fontVariant: ['tabular-nums'] },
  macroOfTarget: { fontVariant: ['tabular-nums'] },
  bar: { borderRadius: Radius.pill, overflow: 'hidden' },
  barFill: { height: '100%', borderRadius: Radius.pill },
  link: { alignSelf: 'flex-start' },
});
