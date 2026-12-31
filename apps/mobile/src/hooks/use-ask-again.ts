import { useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';

/**
 * Asks again for everything on screen that could not be loaded, such as without a connection, and for nothing that was.
 * A tab runs it on each visit: it stays open, so what failed would otherwise never be asked for again.
 */
export function useAskAgain() {
  const queryClient = useQueryClient();
  return useCallback(() => {
    void queryClient.refetchQueries({ type: 'active', predicate: ({ state }) => state.status === 'error' }, { cancelRefetch: false });
  }, [queryClient]);
}
