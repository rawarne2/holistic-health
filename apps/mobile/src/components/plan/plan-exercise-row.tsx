import { PLAN_LIMITS } from '@hh/shared';
import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { IconButton } from '@/components/icon-button';
import { NumberField } from '@/components/targets/number-field';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { displayName } from '@/lib/exercise-name';
import { hasReps, type PlanExerciseForm } from '@/lib/plan-form';

type Props = {
  planned: PlanExerciseForm;
  onChange: (change: Partial<Pick<PlanExerciseForm, 'sets' | 'repsFrom' | 'repsTo'>>) => void;
  onRemove: () => void;
};

/** One exercise of a planned workout: how many sets, and the reps to aim for if it is counted in reps. */
export function PlanExerciseRow({ planned, onChange, onRemove }: Props) {
  const theme = useTheme();
  const { exercise, sets, repsFrom, repsTo } = planned;
  const name = displayName(exercise.name);
  return (
    <View style={[styles.row, { borderTopColor: theme.separator }]}>
      <View style={styles.header}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={name}
          accessibilityHint="Shows the muscles, equipment and steps"
          hitSlop={Spacing.two}
          onPress={() => router.navigate({ pathname: '/exercise', params: { id: exercise.id } })}
          style={({ pressed }) => [styles.name, pressed ? styles.pressed : null]}>
          <ThemedText type="smallBold" themeColor="accent">
            {name}
          </ThemedText>
        </Pressable>
        <IconButton icon={{ ios: 'trash', android: 'delete', web: 'delete' }} label={`Remove ${name}`} onPress={onRemove} />
      </View>
      <View style={styles.fields}>
        <View style={styles.sets}>
          <ThemedText type="small" themeColor="textSecondary">
            Sets
          </ThemedText>
          <View style={styles.stepper}>
            <IconButton
              icon={{ ios: 'minus.circle', android: 'remove_circle_outline', web: 'remove_circle_outline' }}
              label={`One set fewer, ${name}`}
              color="accent"
              disabled={sets <= 1}
              onPress={() => onChange({ sets: sets - 1 })}
            />
            <ThemedText
              type="smallBold"
              style={styles.count}
              accessibilityLiveRegion="polite"
              accessibilityLabel={`${sets} ${sets === 1 ? 'set' : 'sets'}`}>
              {sets}
            </ThemedText>
            <IconButton
              icon={{ ios: 'plus.circle', android: 'add_circle_outline', web: 'add_circle_outline' }}
              label={`One set more, ${name}`}
              color="accent"
              disabled={sets >= PLAN_LIMITS.sets}
              onPress={() => onChange({ sets: sets + 1 })}
            />
          </View>
        </View>
        {hasReps(exercise) ? (
          <>
            <NumberField
              label="Reps from"
              spokenLabel={`Reps from, ${name}`}
              value={repsFrom}
              onChangeText={(text) => onChange({ repsFrom: text })}
              fill="backgroundSelected"
              selectTextOnFocus
            />
            <NumberField
              label="to"
              spokenLabel={`Reps to, ${name}`}
              value={repsTo}
              onChangeText={(text) => onChange({ repsTo: text })}
              fill="backgroundSelected"
              selectTextOnFocus
            />
          </>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: Spacing.three, gap: Spacing.two },
  header: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  name: { flex: 1 },
  pressed: { opacity: 0.5 },
  fields: { flexDirection: 'row', gap: Spacing.three },
  sets: { gap: Spacing.one },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: Spacing.one, minHeight: 50 },
  count: { fontSize: 17, minWidth: 24, textAlign: 'center', fontVariant: ['tabular-nums'] },
});
