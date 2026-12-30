import { router } from 'expo-router';
import { useEffect } from 'react';
import { AccessibilityInfo, StyleSheet, View } from 'react-native';

import { Button } from '@/components/button';
import { ButtonRow } from '@/components/button-row';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { useTrayBarBottom } from '@/components/tray-bar';
import { Radius, Spacing } from '@/constants/theme';
import { useEarlier } from '@/ctx/earlier';
import { useTray } from '@/ctx/tray';
import { useTheme } from '@/hooks/use-theme';

const TITLE = 'Anything else from earlier?';
const BODY = "If you had something before this and want it in your log, you can add it now. If not, you're all set.";

/**
 * Asked once after a new entry with a long gap before it. Floats where the tray bar would, which is hidden while
 * the tray is empty; starting something new in the tray puts the question away. `lift` clears the workout bar.
 */
export function EarlierCard({ lift = 0 }: { lift?: number }) {
  const theme = useTheme();
  const { suggested, dismiss } = useEarlier();
  const { tray, dispatch } = useTray();
  const bottom = useTrayBarBottom() + lift;
  const inUse = tray.items.length > 0 || tray.eatenAt !== null || tray.editingMealId !== null;
  const shown = suggested !== null && !inUse;

  useEffect(() => {
    if (suggested && inUse) dismiss();
  }, [suggested, inUse, dismiss]);
  useEffect(() => {
    if (shown) AccessibilityInfo.announceForAccessibilityWithOptions(TITLE, { queue: true });
  }, [shown]);

  if (!shown) return null;

  function add(at: Date) {
    dismiss();
    dispatch({ type: 'setEatenAt', eatenAt: at.toISOString() });
    router.navigate('/food');
  }

  return (
    <ThemedView type="backgroundElement" style={[styles.card, { bottom, borderColor: theme.separator }]}>
      <ThemedText type="heading">{TITLE}</ThemedText>
      <ThemedText themeColor="textSecondary">{BODY}</ThemedText>
      <View style={styles.actions}>
        <ButtonRow>
          <Button label="Add something" onPress={() => add(suggested)} />
          <Button label="No, that's all" kind="secondary" onPress={dismiss} />
        </ButtonRow>
      </View>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  card: {
    position: 'absolute',
    left: Spacing.four,
    right: Spacing.four,
    padding: Spacing.three,
    gap: Spacing.two,
    borderRadius: Radius.card,
    // Shadows do not show in dark mode: the outline sets the card off from the cards under it.
    borderWidth: StyleSheet.hairlineWidth,
    // The tray bar's shadow, a little stronger: a white card over white cards.
    shadowColor: '#000000',
    shadowOpacity: 0.24,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 4 },
    elevation: 10,
  },
  actions: { paddingTop: Spacing.one },
});
