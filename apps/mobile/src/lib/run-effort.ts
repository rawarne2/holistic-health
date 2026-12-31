import type { Run } from '@hh/shared';

/** How long after its start a run is still fresh enough to ask about. */
const ASK_MS = 24 * 60 * 60_000;

/** Ask how hard it was: an imported run without an effort, not skipped, started less than 24 hours ago. */
export const asksEffort = (run: Run, now: Date): boolean =>
  run.source === 'health' && run.effort === null && !run.effort_skipped && now.getTime() - Date.parse(run.started_at) < ASK_MS;
