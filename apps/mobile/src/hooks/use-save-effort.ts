import type { Run } from '@hh/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';

import { effortChange, RUNS_KEY, saveEffort } from '@/lib/runs';

/** Saves the answer to "How hard was it?" (null is Skip). Shown at once, and put back if saving fails. */
export function useSaveEffort(run: Run) {
  const queryClient = useQueryClient();
  /** Every list of runs that is loaded, and the run on its own. */
  const change = (part: Partial<Run>) =>
    queryClient.setQueriesData<Run[] | Run | null>({ queryKey: RUNS_KEY }, (data) => {
      if (!data) return data;
      const changed = (one: Run) => (one.id === run.id ? { ...one, ...part } : one);
      return Array.isArray(data) ? data.map(changed) : changed(data);
    });
  return useMutation({
    mutationFn: (effort: number | null) => saveEffort(run, effort),
    onMutate: async (effort) => {
      await queryClient.cancelQueries({ queryKey: RUNS_KEY });
      change(effortChange(run, effort));
    },
    onError: () => change({ effort: run.effort, edited: run.edited, effort_skipped: run.effort_skipped }),
    onSettled: () => void queryClient.invalidateQueries({ queryKey: RUNS_KEY }),
  });
}
