import type { Run } from '@hh/shared';
import { useQuery } from '@tanstack/react-query';

import { RunRow } from '@/components/run/run-row';
import { useDistanceUnit } from '@/hooks/use-distance-unit';
import { planQuery } from '@/lib/plan';
import { closedNames } from '@/lib/plan-logic';

/** Runs of several days, newest first. `runs` may hold more than `shown`: a day's other runs decide what each closed. */
export function RunList({ runs, shown = runs.length }: { runs: Run[]; shown?: number }) {
  const unit = useDistanceUnit();
  const plan = useQuery(planQuery);
  if (!unit) return null;
  const names = plan.data ? closedNames(plan.data, runs) : null;
  return runs.slice(0, shown).map((run) => <RunRow key={run.id} run={run} plannedName={names?.get(run.id) ?? null} unit={unit} withDay />);
}
