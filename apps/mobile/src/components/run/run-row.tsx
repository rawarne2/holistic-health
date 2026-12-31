import { runTitle, type DistanceUnit, type Run } from '@hh/shared';
import { router } from 'expo-router';
import { Alert, Pressable, StyleSheet, View } from 'react-native';

import { IconButton } from '@/components/icon-button';
import { EffortPicker } from '@/components/run/effort-picker';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { TextLink } from '@/components/workout/exercise-choices';
import { Radius, Spacing } from '@/constants/theme';
import { useNow } from '@/hooks/use-now';
import { useSaveEffort } from '@/hooks/use-save-effort';
import { asksEffort } from '@/lib/run-effort';
import { runLine } from '@/lib/run-text';

type Props = {
  run: Run;
  /** The planned session it closed. */
  plannedName: string | null;
  unit: DistanceUnit;
  /** In a list of several days: says which one. */
  withDay?: boolean;
  /** When given, a menu (the ellipsis) offers Edit and Delete. Today uses it; the lists on Train do not. */
  onDelete?: () => void;
};

/** One run: its name, when, how far and how long. An imported one asks how hard it was for a day. */
export function RunRow({ run, plannedName, unit, withDay = false, onDelete }: Props) {
  const now = useNow();
  const effort = useSaveEffort(run);
  const title = runTitle(run.kind, plannedName);
  const line = runLine(run, unit, withDay);
  const edit = () => router.navigate({ pathname: '/run-edit', params: { id: run.id } });

  return (
    <ThemedView type="backgroundElement" style={styles.card}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${title}, ${line}`}
        accessibilityHint="Opens this run"
        onPress={() => router.navigate({ pathname: '/run', params: { id: run.id } })}
        style={({ pressed }) => [styles.body, pressed ? styles.pressed : null]}>
        <ThemedText type="heading">{title}</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          {line}
        </ThemedText>
      </Pressable>
      {asksEffort(run, now) ? (
        <View style={styles.effort}>
          <ThemedText type="smallBold">How hard was it?</ThemedText>
          <EffortPicker value={null} onChange={(value) => effort.mutate(value)} />
          <TextLink label="Skip" onPress={() => effort.mutate(null)} />
        </View>
      ) : null}
      {effort.error ? (
        <ThemedText themeColor="danger" style={styles.error}>
          {effort.error.message}
        </ThemedText>
      ) : null}
      {onDelete ? (
        <View style={styles.more}>
          <IconButton
            icon={{ ios: 'ellipsis', android: 'more_horiz', web: 'more_horiz' }}
            label={`More for ${title}`}
            onPress={() =>
              Alert.alert(title, undefined, [
                { text: 'Edit', onPress: edit },
                { text: 'Delete', style: 'destructive', onPress: onDelete },
                { text: 'Cancel', style: 'cancel' },
              ])
            }
          />
        </View>
      ) : null}
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: Radius.card },
  body: { padding: Spacing.three, paddingRight: Spacing.six, gap: Spacing.one },
  pressed: { opacity: 0.6 },
  effort: { paddingHorizontal: Spacing.three, paddingBottom: Spacing.three, gap: Spacing.two, alignItems: 'flex-start' },
  error: { paddingHorizontal: Spacing.three, paddingBottom: Spacing.three },
  more: { position: 'absolute', top: Spacing.two, right: Spacing.two },
});
