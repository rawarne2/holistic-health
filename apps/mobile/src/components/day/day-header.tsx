import DateTimePicker from '@react-native-community/datetimepicker';
import { useState, type ReactNode } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { IconButton } from '@/components/icon-button';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Radius, Spacing } from '@/constants/theme';
import { addDays, clampToToday, dayTitle, isToday } from '@/lib/day';

type Props = {
  /** The day on screen. Only its calendar day counts, never its time. */
  date: Date;
  onChangeDate: (date: Date) => void;
  /** Shown at the right end of the row, e.g. Today's profile button. */
  trailing?: ReactNode;
};

/** A day's title with ‹ and › to step a day, the calendar behind the title, and a Today button on any other day. */
export function DayHeader({ date, onChangeDate, trailing }: Props) {
  const [choosing, setChoosing] = useState(false);
  const now = new Date();
  const onToday = isToday(date, now);
  const title = dayTitle(date, now);
  // The full date above the title, e.g. "Tuesday, December 8" (with the year outside this year).
  const dateLine = date.toLocaleDateString([], {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    ...(date.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }),
  });

  return (
    <View style={styles.row}>
      <View style={styles.dayGroup}>
        <IconButton
          icon={{ ios: 'chevron.left', android: 'chevron_left', web: 'chevron_left' }}
          label="Previous day"
          color="accent"
          onPress={() => onChangeDate(addDays(date, -1))}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${title}, ${dateLine}`}
          accessibilityHint="Opens a calendar to choose a day"
          onPress={() => setChoosing(true)}
          style={styles.titleBlock}>
          <ThemedText
            type="small"
            themeColor="textSecondary"
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.7}>
            {dateLine}
          </ThemedText>
          <ThemedText type="subtitle" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>
            {title}
          </ThemedText>
        </Pressable>
        <IconButton
          icon={{ ios: 'chevron.right', android: 'chevron_right', web: 'chevron_right' }}
          label="Next day"
          color="accent"
          disabled={onToday}
          onPress={() => onChangeDate(clampToToday(addDays(date, 1)))}
        />
      </View>
      <View style={styles.end}>
        {onToday ? null : (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Today"
            accessibilityHint="Shows today"
            hitSlop={Spacing.two}
            onPress={() => onChangeDate(new Date())}>
            <ThemedView type="accentSoft" style={styles.todayButton}>
              <ThemedText type="smallBold" themeColor="accent">
                Today
              </ThemedText>
            </ThemedView>
          </Pressable>
        )}
        {trailing}
      </View>

      <Modal visible={choosing} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setChoosing(false)}>
        <ThemedView style={styles.sheet}>
          <SafeAreaView style={styles.sheetContent}>
            <Pressable accessibilityRole="button" onPress={() => setChoosing(false)}>
              <ThemedText type="linkPrimary">Close</ThemedText>
            </Pressable>
            <ThemedText type="subtitle">Choose a day</ThemedText>
            {/* iOS only for now: Android needs DateTimePickerAndroid.open before Android ships (pre-release checklist). */}
            <DateTimePicker
              // The shown day can be noon today, later than now: the picker's value may not pass its maximum.
              value={date.getTime() > now.getTime() ? now : date}
              mode="date"
              display="inline"
              maximumDate={now}
              onValueChange={(_, picked) => {
                setChoosing(false);
                onChangeDate(clampToToday(picked));
              }}
            />
          </SafeAreaView>
        </ThemedView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', gap: Spacing.two },
  // Shrinks before the buttons at the end do, so a long title scales down instead of pushing them off screen.
  dayGroup: { flexDirection: 'row', alignItems: 'flex-end', flexShrink: 1 },
  titleBlock: { flexShrink: 1 },
  end: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  todayButton: { paddingVertical: Spacing.one, paddingHorizontal: Spacing.three, borderRadius: Radius.pill },
  sheet: { flex: 1 },
  sheetContent: { flex: 1, padding: Spacing.four, gap: Spacing.three },
});
