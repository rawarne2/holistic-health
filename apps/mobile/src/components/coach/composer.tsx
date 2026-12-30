import { COACH_LIMITS } from '@hh/shared';
import { StyleSheet, TextInput, useWindowDimensions, View } from 'react-native';

import { Button } from '@/components/button';
import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { grouped } from '@/lib/target-text';

type Props = {
  text: string;
  onChangeText: (text: string) => void;
  canSend: boolean;
  sending: boolean;
  onSend: () => void;
};

/** The message field, which grows to about five lines and then scrolls, and Send. */
export function Composer({ text, onChangeText, canSend, sending, onSend }: Props) {
  const theme = useTheme();
  const { fontScale } = useWindowDimensions();
  const length = text.trim().length;

  return (
    <View style={styles.wrap}>
      {/* Said, not cut off: a long paste would lose its end without a word. */}
      {length > COACH_LIMITS.message ? (
        <ThemedText type="small" themeColor="danger">
          {grouped(length)} of {grouped(COACH_LIMITS.message)} characters. Shorten it to send.
        </ThemedText>
      ) : null}
      <View style={styles.row}>
        <TextInput
          style={[
            styles.input,
            {
              color: theme.text,
              backgroundColor: theme.backgroundElement,
              maxHeight: 5 * LINE_HEIGHT * fontScale + 2 * INPUT_PADDING,
              // Emptied by Send, the field would keep the height of what was sent: iOS measures it again only on typing.
              height: text === '' ? Math.max(LINE_HEIGHT * fontScale + 2 * INPUT_PADDING, MIN_HEIGHT) : undefined,
            },
          ]}
          value={text}
          onChangeText={onChangeText}
          placeholder="Message"
          placeholderTextColor={theme.textSecondary}
          accessibilityLabel="Message to the coach"
          multiline
        />
        <Button label="Send" accessibilityLabel={sending ? 'Sending' : 'Send'} disabled={!canSend} onPress={onSend} />
      </View>
    </View>
  );
}

/** One line of 16pt system text. */
const LINE_HEIGHT = 20;
const INPUT_PADDING = 15;
/** As tall as Send. */
const MIN_HEIGHT = 50;

const styles = StyleSheet.create({
  wrap: { paddingHorizontal: Spacing.four, paddingTop: Spacing.two, gap: Spacing.one },
  row: { flexDirection: 'row', alignItems: 'flex-end', gap: Spacing.two },
  // One line is as tall as Send. Not paddingVertical: a multiline field's own paddingTop on iOS would win over it.
  input: {
    flex: 1,
    minHeight: MIN_HEIGHT,
    paddingHorizontal: Spacing.three,
    paddingTop: INPUT_PADDING,
    paddingBottom: INPUT_PADDING,
    borderRadius: Radius.control,
    fontSize: 16,
  },
});
