import type { CoachMessage } from '@hh/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Alert } from 'react-native';

import { clearCoach, coachQuery } from '@/lib/coach';

/** Clear chat, for the Coach tab and the AI features screen: asks first, then deletes the conversation everywhere. */
export function useClearChat() {
  const queryClient = useQueryClient();
  const { queryKey } = coachQuery;
  const clear = useMutation({
    mutationFn: clearCoach,
    onSuccess: async () => {
      // A read still under way would bring the messages back.
      await queryClient.cancelQueries({ queryKey });
      queryClient.setQueryData<CoachMessage[]>(queryKey, []);
      void queryClient.invalidateQueries({ queryKey });
    },
  });

  /** `onConfirm` runs when you say yes, `onCleared` once the chat is gone. */
  function confirmClear({ onConfirm, onCleared }: { onConfirm?: () => void; onCleared?: () => void } = {}) {
    Alert.alert('Clear this chat?', 'Your food, workouts and plan stay.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Clear chat',
        style: 'destructive',
        onPress: () => {
          onConfirm?.();
          clear.mutate(undefined, { onSuccess: onCleared });
        },
      },
    ]);
  }

  return { clear, confirmClear };
}
