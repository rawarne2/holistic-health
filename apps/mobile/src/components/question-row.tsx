import { NOT_SURE, type ItemQuestion } from '@hh/shared';
import { StyleSheet, View } from 'react-native';

import { Chip } from '@/components/chip';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';

type Props = {
  question: ItemQuestion;
  /** The answer tapped so far, or null. */
  answer: string | null;
  busy: boolean;
  onAnswer: (label: string) => void;
};

/** An item's one question, answered with a single tap. "Not sure" is always offered. */
export function QuestionRow({ question, answer, busy, onAnswer }: Props) {
  const labels = [...question.answers.map((choice) => choice.label), NOT_SURE];
  return (
    <View style={styles.block}>
      <ThemedText type="small" themeColor="textSecondary">
        {question.text}
      </ThemedText>
      <View style={styles.chips}>
        {labels.map((label) => (
          <Chip
            key={label}
            label={label}
            selected={answer === label}
            onPress={() => {
              if (!busy) onAnswer(label);
            }}
          />
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  block: { gap: Spacing.one },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
});
