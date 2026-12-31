import { openSessions, RUN_KINDS, RUN_LIMITS, runForPlan, runTitle, sessionsForDay, sessionSummary, type DistanceUnit, type PlanSession, type Run } from '@hh/shared';
import DateTimePicker from '@react-native-community/datetimepicker';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { Children, useRef, useState, type ReactNode } from 'react';
import { AccessibilityInfo, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/button';
import { Chip } from '@/components/chip';
import { LoadError } from '@/components/load-error';
import { EffortPicker } from '@/components/run/effort-picker';
import { SheetHeader } from '@/components/sheet-header';
import { NumberField } from '@/components/targets/number-field';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { TimeRow } from '@/components/time-row';
import { TextLink } from '@/components/workout/exercise-choices';
import { Radius, Spacing } from '@/constants/theme';
import { useDistanceUnit } from '@/hooks/use-distance-unit';
import { useLargeText } from '@/hooks/use-large-text';
import { useNow } from '@/hooks/use-now';
import { useTheme } from '@/hooks/use-theme';
import { dayFromKey, dayKey, dayName, isSameDay } from '@/lib/day';
import { planQuery } from '@/lib/plan';
import { changedValues, emptyRunForm, formFromRun, offeredKind, readRunForm, startOf, type RunForm } from '@/lib/run-form';
import { clockText } from '@/lib/run-text';
import { addRun, changeRun, dayRunsQuery, newRunId, runQuery, RUNS_KEY } from '@/lib/runs';

const UNIT_WORDS: Record<DistanceUnit, string> = { mi: 'miles', km: 'kilometers' };
const CLIMB_WORDS: Record<DistanceUnit, string> = { mi: 'feet', km: 'meters' };

/** The day a `date` param names, or null when it is missing or not a day. */
function dayParam(date: string | undefined): Date | null {
  if (!date) return null;
  try {
    return dayFromKey(date);
  } catch {
    return null;
  }
}

/**
 * Log a run, or change one (`id`). `date` is the past day it is for. A planned run fills in its distance: the one
 * `plannedKey` names, or else the first of that day that no run has closed.
 */
export default function RunEditScreen() {
  const { id, date, plannedKey } = useLocalSearchParams<{ id?: string; date?: string; plannedKey?: string }>();
  const unit = useDistanceUnit();
  const before = useQuery({ ...runQuery(id ?? ''), enabled: Boolean(id) });
  const plan = useQuery({ ...planQuery, enabled: !id });
  const [opened] = useState(() => new Date());
  // Today is no past day, not even once it is past midnight: the run still ended just now.
  const asked = dayParam(date);
  const day = asked && !isSameDay(asked, opened) ? asked : null;
  const runs = useQuery({ ...dayRunsQuery(day ?? opened), enabled: !id });

  function plannedRun(): PlanSession | null {
    if (!plan.data) return null;
    const { sessions } = sessionsForDay(plan.data, dayKey(day ?? opened));
    const open = openSessions(sessions, (runs.data ?? []).map((run) => runForPlan(run.distance_m)));
    // Among all of the day's, also one that a run closes: that run may be on its way out.
    const named = sessions.find(({ session }) => session.kind === 'run' && session.key === plannedKey);
    return (named ?? open.find(({ session }) => session.kind === 'run'))?.session ?? null;
  }
  // Without the plan the form still opens: it only fills in less.
  const ready = unit !== null && (id ? Boolean(before.data) : !plan.isPending && !runs.isPending);

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.container}>
        <SheetHeader onClose={() => router.back()} />
        {ready ? (
          <Editor before={before.data ?? null} planned={id ? null : plannedRun()} day={day} unit={unit} />
        ) : before.error ? (
          <View style={styles.content}>
            <LoadError message={before.error.message} />
          </View>
        ) : (
          <ThemedText style={styles.content}>{id && before.isSuccess ? 'This run is no longer there.' : 'Loading…'}</ThemedText>
        )}
      </SafeAreaView>
    </ThemedView>
  );
}

type EditorProps = { before: Run | null; planned: PlanSession | null; day: Date | null; unit: DistanceUnit };

function Editor({ before: loaded, planned: offered, day, unit }: EditorProps) {
  const theme = useTheme();
  const queryClient = useQueryClient();
  const now = useNow();
  // As they were when the form opened: a refresh behind it must not change what "changed" means, or the title.
  const [before] = useState(loaded);
  const [planned] = useState(offered);
  const [form, setForm] = useState(() => (before ? formFromRun(before, unit) : emptyRunForm(planned, unit)));
  const [newId] = useState(newRunId);
  const [more, setMore] = useState(() => before !== null && [before.avg_hr, before.max_hr, before.climb_m, before.note].some((value) => value !== null));
  const [picker, setPicker] = useState<'date' | 'time' | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const set = (change: Partial<RunForm>) => {
    setProblem(null);
    setForm((current) => ({ ...current, ...change }));
  };
  const digits = (field: 'hours' | 'minutes' | 'seconds' | 'avgHr' | 'maxHr' | 'climb') => (text: string) => {
    const next = text.replace(/\D/g, '').slice(0, 5);
    // The field sends its text again when it loses focus.
    if (next !== form[field]) set({ [field]: next });
  };

  // Set synchronously on tap, so a quick double tap saves once.
  const saving = useRef(false);
  const save = useMutation({
    mutationFn: ({ values, edited }: Extract<ReturnType<typeof readRunForm>, { ok: true }>) =>
      before ? changeRun(before.id, changedValues(before, values), edited) : addRun(newId, values, edited),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: RUNS_KEY });
      // The check-in and the weekly review, which count runs, are under this key.
      void queryClient.invalidateQueries({ queryKey: ['meals'] });
      router.back();
    },
    onError: () => {
      saving.current = false;
    },
  });

  function saveNow() {
    if (saving.current) return;
    const read = readRunForm(form, unit, before, day, new Date(), offeredKind(planned));
    if (!read.ok) {
      setProblem(read.problem);
      AccessibilityInfo.announceForAccessibility(read.problem);
      return;
    }
    saving.current = true;
    save.mutate(read);
  }

  const start = startOf(form, day, now);
  function pickStart(change: (next: Date) => void) {
    const next = new Date(start);
    next.setSeconds(0, 0);
    change(next);
    set({ startedAt: next });
  }
  const said = problem ?? save.error?.message ?? null;

  return (
    <ScrollView
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      // The number pad has no Done key, so a drag closes it.
      keyboardDismissMode="on-drag"
      automaticallyAdjustKeyboardInsets>
      <View>
        <ThemedText type="subtitle">{before ? 'Edit run' : 'Log a run'}</ThemedText>
        {day ? <ThemedText themeColor="textSecondary">{dayName(day)}</ThemedText> : null}
        {planned ? <ThemedText themeColor="textSecondary">Planned: {sessionSummary(planned)}</ThemedText> : null}
      </View>

      <Fields>
        <NumberField
          label={`Distance in ${UNIT_WORDS[unit]}`}
          value={form.distance}
          onChangeText={(distance) => (distance === form.distance ? undefined : set({ distance }))}
          decimal
          selectTextOnFocus
        />
      </Fields>
      <Fields>
        <NumberField label="Hours" value={form.hours} onChangeText={digits('hours')} selectTextOnFocus />
        <NumberField label="Minutes" value={form.minutes} onChangeText={digits('minutes')} selectTextOnFocus />
        <NumberField label="Seconds" value={form.seconds} onChangeText={digits('seconds')} selectTextOnFocus />
      </Fields>

      <ThemedView type="backgroundElement" style={styles.card}>
        <ThemedText type="heading">How hard was it?</ThemedText>
        {/* Optional: tapping the chosen one again clears it. */}
        <EffortPicker value={form.effort} onChange={(effort) => set({ effort: effort === form.effort ? null : effort })} />
      </ThemedView>

      {/* iOS only for now: Android needs DateTimePickerAndroid.open before Android ships. */}
      <ThemedView type="backgroundElement" style={styles.times}>
        <TimeRow label="Date" value={dayName(start)} open={picker === 'date'} onPress={() => setPicker(picker === 'date' ? null : 'date')} />
        {picker === 'date' ? (
          <DateTimePicker
            value={start}
            mode="date"
            display="spinner"
            maximumDate={new Date()}
            onValueChange={(_, date) => pickStart((next) => next.setFullYear(date.getFullYear(), date.getMonth(), date.getDate()))}
          />
        ) : null}
        <TimeRow
          label="Start time"
          value={clockText(start.toISOString())}
          open={picker === 'time'}
          onPress={() => setPicker(picker === 'time' ? null : 'time')}
          divided
        />
        {picker === 'time' ? (
          <DateTimePicker
            value={start}
            mode="time"
            display="spinner"
            onValueChange={(_, date) => pickStart((next) => next.setHours(date.getHours(), date.getMinutes()))}
          />
        ) : null}
      </ThemedView>

      {more ? (
        <>
          <View style={styles.group}>
            <ThemedText type="small" themeColor="textSecondary">
              Kind of run
            </ThemedText>
            <View style={styles.chips}>
              {RUN_KINDS.map((kind) => (
                <Chip key={kind} label={kind === 'other' ? 'Other' : runTitle(kind, null)} selected={form.kind === kind} onPress={() => set({ kind })} />
              ))}
            </View>
          </View>
          <Fields>
            <NumberField label="Average heart rate" value={form.avgHr} onChangeText={digits('avgHr')} selectTextOnFocus />
            <NumberField label="Highest heart rate" value={form.maxHr} onChangeText={digits('maxHr')} selectTextOnFocus />
          </Fields>
          <Fields>
            <NumberField label={`Climb in ${CLIMB_WORDS[unit]}`} value={form.climb} onChangeText={digits('climb')} selectTextOnFocus />
          </Fields>
          <View style={styles.group}>
            <ThemedText type="small" themeColor="textSecondary">
              Note
            </ThemedText>
            <TextInput
              style={[styles.note, { color: theme.text, backgroundColor: theme.backgroundElement }]}
              value={form.note}
              onChangeText={(note) => set({ note })}
              accessibilityLabel="Note"
              maxLength={RUN_LIMITS.note}
              multiline
            />
          </View>
        </>
      ) : (
        <TextLink label="More: kind, heart rate, climb, note" onPress={() => setMore(true)} />
      )}

      {said ? <ThemedText themeColor="danger">{said}</ThemedText> : null}
      <Button label={save.isPending ? 'Saving…' : 'Save'} disabled={save.isPending || save.isSuccess} onPress={saveNow} />
    </ScrollView>
  );
}

/** Fields side by side. At large text their names would break, so they go under each other. */
function Fields({ children }: { children: ReactNode }) {
  const largeText = useLargeText();
  if (!largeText) return <View style={styles.fields}>{children}</View>;
  return Children.map(children, (field) => <View style={styles.fields}>{field}</View>);
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: Spacing.four, gap: Spacing.three },
  fields: { flexDirection: 'row', alignItems: 'flex-end', gap: Spacing.two },
  card: { padding: Spacing.three, borderRadius: Radius.card, gap: Spacing.three },
  times: { borderRadius: Radius.card, paddingHorizontal: Spacing.three },
  group: { gap: Spacing.two },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  note: { minHeight: 88, padding: Spacing.three, borderRadius: Radius.control, fontSize: 17, textAlignVertical: 'top' },
});
