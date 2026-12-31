import { addDaysToKey, currentRacePlan, RACE_PLAN_LIMITS, timeToGo, type DistanceUnit, type TrainingPlan } from '@hh/shared';
import DateTimePicker from '@react-native-community/datetimepicker';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { AccessibilityInfo, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/button';
import { Chip } from '@/components/chip';
import { LoadError } from '@/components/load-error';
import { SheetHeader } from '@/components/sheet-header';
import { NumberField } from '@/components/targets/number-field';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { TimeRow } from '@/components/time-row';
import { Radius, Spacing } from '@/constants/theme';
import { useDistanceUnit } from '@/hooks/use-distance-unit';
import { useTheme } from '@/hooks/use-theme';
import { dayFromKey, dayKey, dayName } from '@/lib/day';
import { planQuery } from '@/lib/plan';
import { newSessionKey, startRacePlan, type NewRacePlan } from '@/lib/race-plan';
import { emptyPlanForm, RACES, readPlanForm, type NewPlanForm } from '@/lib/race-plan-form';

/** Starts a dated plan: a race or an end date, and what its days begin with. */
export default function NewRacePlanScreen() {
  const plan = useQuery(planQuery);
  const unit = useDistanceUnit();
  const running = plan.data ? currentRacePlan(plan.data, dayKey(new Date())) : null;
  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.container}>
        <SheetHeader onClose={() => router.back()} />
        {plan.data && unit && running ? (
          <View style={styles.content}>
            <ThemedText>{`One plan runs at a time. End ${running.name} first.`}</ThemedText>
            <Button label={`Open ${running.name}`} onPress={() => router.replace('/race-plan')} />
          </View>
        ) : plan.data && unit ? (
          <Form saved={plan.data} unit={unit} />
        ) : (
          <View style={styles.content}>{plan.error ? <LoadError message={plan.error.message} /> : <ThemedText>Loading…</ThemedText>}</View>
        )}
      </SafeAreaView>
    </ThemedView>
  );
}

function Form({ saved, unit }: { saved: TrainingPlan; unit: DistanceUnit }) {
  const theme = useTheme();
  const queryClient = useQueryClient();
  const [form, setForm] = useState(() => emptyPlanForm(dayKey(new Date())));
  const [picker, setPicker] = useState<'starts_on' | 'ends_on' | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const set = (change: Partial<NewPlanForm>) => {
    setProblem(null);
    setForm((current) => ({ ...current, ...change }));
  };

  // Set synchronously on tap, so a quick double tap starts one plan.
  const starting = useRef(false);
  const start = useMutation({
    mutationFn: (plan: NewRacePlan) => startRacePlan(plan),
    onSuccess: async () => {
      // Loaded before the plan's own screen opens, or that would say that no plan is running.
      await queryClient.invalidateQueries({ queryKey: planQuery.queryKey });
      router.replace('/race-plan');
    },
    onError: () => {
      starting.current = false;
      // It may have started and only the answer was lost: then this screen says so and leads to it.
      void queryClient.invalidateQueries({ queryKey: planQuery.queryKey });
    },
  });

  function startNow() {
    if (starting.current) return;
    const read = readPlanForm(form, saved, unit, dayKey(new Date()), newSessionKey);
    if ('problem' in read) {
      setProblem(read.problem);
      AccessibilityInfo.announceForAccessibility(read.problem);
      return;
    }
    starting.current = true;
    start.mutate(read.plan);
  }

  const dateRow = (field: 'starts_on' | 'ends_on', label: string, divided = false) => (
    <>
      <TimeRow label={label} value={dayName(dayFromKey(form[field]))} open={picker === field} onPress={() => setPicker(picker === field ? null : field)} divided={divided} />
      {picker === field ? (
        <DateTimePicker
          value={dayFromKey(form[field])}
          mode="date"
          display="spinner"
          minimumDate={new Date()}
          onValueChange={(_, date) => set({ [field]: dayKey(date) })}
        />
      ) : null}
    </>
  );
  const isRace = form.race !== 'none';
  const said = problem ?? start.error?.message ?? null;

  return (
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" automaticallyAdjustKeyboardInsets>
      <View>
        <ThemedText type="subtitle">Start a plan</ThemedText>
        <ThemedText themeColor="textSecondary">
          Every day can be different. Your weekly plan waits, unchanged, and is back the day after this one ends.
        </ThemedText>
      </View>
      <View style={styles.group}>
        <ThemedText type="small" themeColor="textSecondary">
          Name
        </ThemedText>
        <TextInput
          style={[styles.input, { color: theme.text, backgroundColor: theme.backgroundElement }]}
          value={form.name}
          onChangeText={(name) => set({ name })}
          placeholder="e.g. Spring 10K"
          placeholderTextColor={theme.textSecondary}
          accessibilityLabel="Name"
          maxLength={RACE_PLAN_LIMITS.name}
          returnKeyType="done"
        />
      </View>
      <View style={styles.group}>
        <ThemedText type="small" themeColor="textSecondary">
          Race
        </ThemedText>
        <View style={styles.chips}>
          {RACES.map(({ id, label }) => (
            <Chip key={id} label={label} selected={form.race === id} onPress={() => set({ race: id })} />
          ))}
          <Chip label="Other distance" selected={form.race === 'other'} onPress={() => set({ race: 'other' })} />
          <Chip label="No race" selected={form.race === 'none'} onPress={() => set({ race: 'none' })} />
        </View>
      </View>
      {form.race === 'other' ? (
        <View style={styles.row}>
          <NumberField
            label={`Distance in ${unit === 'mi' ? 'miles' : 'kilometers'}`}
            value={form.distance}
            onChangeText={(distance) => (distance === form.distance ? undefined : set({ distance }))}
            decimal
          />
        </View>
      ) : null}
      {/* iOS only for now, as in run-edit.tsx. */}
      <ThemedView type="backgroundElement" style={styles.dates}>
        {dateRow('starts_on', 'First day')}
        {dateRow('ends_on', isRace ? 'Race day' : 'Last day', true)}
      </ThemedView>
      <ThemedText type="small" themeColor="textSecondary">
        {`${isRace ? 'Race day' : 'Last day'}: ${timeToGo(dayKey(new Date()), form.ends_on)}. The weekly plan is back on ${dayName(dayFromKey(addDaysToKey(form.ends_on, 1)))}.`}
      </ThemedText>
      <View style={styles.group}>
        <ThemedText type="small" themeColor="textSecondary">
          Begin with
        </ThemedText>
        <View style={styles.chips}>
          <Chip label="A copy of my weekly plan" selected={form.begin === 'week'} onPress={() => set({ begin: 'week' })} />
          <Chip label="Empty days" selected={form.begin === 'empty'} onPress={() => set({ begin: 'empty' })} />
        </View>
        <ThemedText type="small" themeColor="textSecondary">
          You can change any day afterwards.
        </ThemedText>
      </View>
      {said ? <ThemedText themeColor="danger">{said}</ThemedText> : null}
      <Button label={start.isPending ? 'Starting…' : 'Start this plan'} disabled={start.isPending || start.isSuccess} onPress={startNow} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: Spacing.four, gap: Spacing.three },
  group: { gap: Spacing.two },
  row: { flexDirection: 'row' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  dates: { borderRadius: Radius.card, paddingHorizontal: Spacing.three },
  input: { padding: Spacing.three, borderRadius: Radius.control, fontSize: 17 },
});
