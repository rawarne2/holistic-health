import { ActivitySchema, GoalSchema, SexSchema, WEEKLY_LB, type Activity, type Goal, type Sex } from '@hh/shared';
import DateTimePicker from '@react-native-community/datetimepicker';
import { SymbolView } from 'expo-symbols';
import { useState, type ReactNode } from 'react';
import { Keyboard, Pressable, StyleSheet, View } from 'react-native';

import { Chip } from '@/components/chip';
import { NumberField } from '@/components/targets/number-field';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { addDays, dayFromKey, dayKey } from '@/lib/day';
import type { Units } from '@/lib/targets';
import { chooseGoal, paceText, typeMeasure, type MeasureField, type TargetsForm } from '@/lib/targets-form';

const GOAL_NAMES: Record<Goal, string> = { lose: 'Lose', maintain: 'Maintain', gain: 'Gain' };
const SEX_NAMES: Record<Sex, string> = { female: 'Female', male: 'Male', unspecified: 'Prefer not to say' };
const ACTIVITY_INFO: Record<Activity, { title: string; detail: string }> = {
  sedentary: { title: 'Mostly sitting', detail: 'Little or no exercise' },
  light: { title: 'Light', detail: 'Exercise 1 to 3 days a week' },
  moderate: { title: 'Moderate', detail: 'Exercise 3 to 5 days a week' },
  very: { title: 'Very active', detail: 'Exercise 6 to 7 days a week' },
  extra: { title: 'Extremely active', detail: 'Hard training every day, or a physical job' },
};
const UNIT_NAMES: Record<Units, string> = { imperial: 'Pounds and feet', metric: 'Kilograms and cm' };

/** Where the date of birth picker opens before one is chosen. */
const FIRST_BIRTH_DATE = '1995-01-01';
const OLDEST_AGE = 120;

type Props = {
  form: TargetsForm;
  /** Takes an updater, so two quick changes never overwrite each other. */
  onChange: (update: (form: TargetsForm) => TargetsForm) => void;
  onChangeUnits: (units: Units) => void;
};

/** The questions behind your targets: goal and pace, sex, date of birth, units, height, weight and activity. */
export function AnswersForm({ form, onChange, onChangeUnits }: Props) {
  const measure = (field: MeasureField, label: string, decimal = false) => (
    <NumberField
      // Its own field for each unit, so switching units never reuses a focused field's text.
      key={field}
      label={label}
      value={form.text[field]}
      onChangeText={(text) => onChange((current) => typeMeasure(current, field, text))}
      decimal={decimal}
    />
  );
  const imperial = form.units === 'imperial';

  return (
    <View style={styles.form}>
      <Question title="Goal">
        <View style={styles.chips}>
          {GoalSchema.options.map((goal) => (
            <Chip
              key={goal}
              label={GOAL_NAMES[goal]}
              selected={form.goal === goal}
              onPress={() => onChange((current) => chooseGoal(current, goal))}
            />
          ))}
        </View>
      </Question>

      {form.goal && form.goal !== 'maintain' ? (
        <Question title="Pace">
          <View style={styles.chips}>
            {WEEKLY_LB[form.goal].map((weeklyLb) => (
              <Chip
                key={weeklyLb}
                label={paceText(weeklyLb, form.units)}
                selected={form.weeklyLb === weeklyLb}
                onPress={() => onChange((current) => ({ ...current, weeklyLb }))}
              />
            ))}
          </View>
        </Question>
      ) : null}

      <Question title="Sex" note="Only used by the formula.">
        <View style={styles.chips}>
          {SexSchema.options.map((sex) => (
            <Chip
              key={sex}
              label={SEX_NAMES[sex]}
              selected={form.sex === sex}
              onPress={() => onChange((current) => ({ ...current, sex }))}
            />
          ))}
        </View>
      </Question>

      <BirthDate value={form.birthDate} onChange={(birthDate) => onChange((current) => ({ ...current, birthDate }))} />

      {/* Above the fields it changes. */}
      <Question title="Units">
        <View style={styles.chips}>
          {(['imperial', 'metric'] as const).map((units) => (
            <Chip key={units} label={UNIT_NAMES[units]} selected={form.units === units} onPress={() => onChangeUnits(units)} />
          ))}
        </View>
      </Question>

      <Question title="Height">
        <View style={styles.fields}>
          {imperial ? (
            <>
              {measure('feet', 'Feet')}
              {measure('inches', 'Inches')}
            </>
          ) : (
            measure('cm', 'Centimeters', true)
          )}
        </View>
      </Question>

      <Question title="Weight">
        <View style={styles.fields}>{imperial ? measure('lb', 'Pounds', true) : measure('kg', 'Kilograms', true)}</View>
      </Question>

      <Question title="Activity">
        {ActivitySchema.options.map((activity) => (
          <ActivityRow
            key={activity}
            {...ACTIVITY_INFO[activity]}
            selected={form.activity === activity}
            onPress={() => onChange((current) => ({ ...current, activity }))}
          />
        ))}
      </Question>
    </View>
  );
}

function Question({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <View style={styles.question}>
      <ThemedText type="smallBold" accessibilityRole="header">
        {title}
      </ThemedText>
      {note ? (
        <ThemedText type="small" themeColor="textSecondary">
          {note}
        </ThemedText>
      ) : null}
      {children}
    </View>
  );
}

/** A row showing the date of birth; tapping it opens the wheel under it, as in a past workout's times. */
function BirthDate({ value, onChange }: { value: string | null; onChange: (birthDate: string) => void }) {
  const [open, setOpen] = useState(false);
  const today = addDays(new Date(), 0);
  const shown = value
    ? dayFromKey(value).toLocaleDateString([], { month: 'long', day: 'numeric', year: 'numeric' })
    : 'Choose';

  return (
    <ThemedView type="backgroundElement" style={styles.birthCard}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Date of birth, ${value ? shown : 'not chosen'}`}
        accessibilityHint={open ? 'Closes the picker' : 'Opens a picker to change it'}
        accessibilityState={{ expanded: open }}
        onPress={() => {
          Keyboard.dismiss(); // it would cover the wheel
          setOpen(!open);
        }}
        style={styles.birthRow}>
        <ThemedText>Date of birth</ThemedText>
        <ThemedText type="smallBold" themeColor={open || !value ? 'accent' : undefined} style={styles.birthValue}>
          {shown}
        </ThemedText>
      </Pressable>
      {/* iOS only for now: Android needs DateTimePickerAndroid.open before Android ships (pre-release checklist). */}
      {open ? (
        <DateTimePicker
          value={dayFromKey(value ?? FIRST_BIRTH_DATE)}
          mode="date"
          display="spinner"
          minimumDate={new Date(today.getFullYear() - OLDEST_AGE, today.getMonth(), today.getDate(), 12)}
          // Noon today, like the value, which may not pass its maximum.
          maximumDate={today}
          onValueChange={(_, date) => onChange(dayKey(date))}
        />
      ) : null}
    </ThemedView>
  );
}

type ActivityRowProps = { title: string; detail: string; selected: boolean; onPress: () => void };

function ActivityRow({ title, detail, selected, onPress }: ActivityRowProps) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${title}, ${detail}`}
      accessibilityState={{ selected }}
      onPress={onPress}>
      <ThemedView
        type={selected ? 'accentSoft' : 'backgroundElement'}
        style={[styles.activityRow, { borderColor: selected ? theme.accent : theme.separator }]}>
        <View style={styles.activityText}>
          <ThemedText>{title}</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            {detail}
          </ThemedText>
        </View>
        {selected ? (
          <SymbolView
            name={{ ios: 'checkmark', android: 'check', web: 'check' }}
            size={18}
            weight="semibold"
            tintColor={theme.accent}
          />
        ) : null}
      </ThemedView>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  form: { gap: Spacing.four },
  question: { gap: Spacing.two },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  fields: { flexDirection: 'row', gap: Spacing.three },
  birthCard: { borderRadius: Radius.card, paddingHorizontal: Spacing.three },
  birthRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.two, minHeight: 48 },
  birthValue: { fontSize: 16 },
  activityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    padding: Spacing.three,
    borderRadius: Radius.control,
    borderWidth: 1,
  },
  activityText: { flex: 1 },
});
