import { RUN_KINDS, type Run, type RunField, type RunValues } from '@hh/shared';
import { z } from 'zod';

import { uuidFrom } from '@/lib/coach-logic';
import { dayKey, dayRange } from '@/lib/day';
import { allRows } from '@/lib/pages';
import { supabase } from '@/lib/supabase';

const UnitSchema = z.enum(['mi', 'km']);
const FieldSchema = z.enum([
  'started_at',
  'distance_m',
  'seconds',
  'kind',
  'effort',
  'avg_hr',
  'max_hr',
  'climb_m',
  'indoor',
  'splits',
  'note',
] satisfies RunField[]);

const RunRowSchema = z
  .object({
    id: z.string(),
    started_at: z.string(),
    distance_m: z.number(),
    seconds: z.number(),
    kind: z.enum(RUN_KINDS),
    effort: z.number().nullable(),
    effort_skipped: z.boolean(),
    avg_hr: z.number().nullable(),
    max_hr: z.number().nullable(),
    climb_m: z.number().nullable(),
    indoor: z.boolean().nullable(),
    splits: z.array(z.object({ meters: z.number(), seconds: z.number() })),
    split_unit: UnitSchema.nullable(),
    note: z.string().nullable(),
    source: z.enum(['typed', 'health']),
    edited: z.array(FieldSchema),
    run_sources: z.array(z.object({ app: z.string() })),
  })
  .transform(({ run_sources, ...run }): Run => ({ ...run, apps: run_sources.map(({ app }) => app) }));

const COLUMNS =
  'id, started_at, distance_m, seconds, kind, effort, effort_skipped, avg_hr, max_hr, climb_m, indoor, splits, split_unit, note, source, edited, run_sources(app)';

const GONE = 'This run is no longer there.';

/** The runs that started in [from, to), earliest first. */
export async function runsBetween(from: Date, to: Date): Promise<Run[]> {
  const { data, error } = await supabase
    .from('runs')
    .select(COLUMNS)
    .gte('started_at', from.toISOString())
    .lt('started_at', to.toISOString())
    .order('started_at');
  if (error) throw new Error(error.message);
  return RunRowSchema.array().parse(data);
}

async function recentRuns(limit: number): Promise<Run[]> {
  const rows = await allRows(async (first, last) =>
    first >= limit
      ? { data: [], error: null }
      : supabase.from('runs').select(COLUMNS).order('started_at', { ascending: false }).order('id').range(first, Math.min(last, limit - 1)),
  );
  return RunRowSchema.array().parse(rows);
}

/** One run, or null when there is no such run. */
async function runById(id: string): Promise<Run | null> {
  // A link can open the screen without an id, or with anything in its place.
  if (!z.guid().safeParse(id).success) return null;
  const { data, error } = await supabase.from('runs').select(COLUMNS).eq('id', id).maybeSingle();
  if (error) throw new Error(error.message);
  return data ? RunRowSchema.parse(data) : null;
}

/** Every key starts with this, so one invalidation refreshes them all. */
export const RUNS_KEY = ['runs'] as const;

/** The runs that started on one local day, earliest first. */
export const dayRunsQuery = (date: Date) => {
  const { start, end } = dayRange(date);
  return { queryKey: ['runs', 'day', dayKey(date)], queryFn: () => runsBetween(new Date(start), new Date(end)) };
};
/** Your latest runs, newest first. */
export const recentRunsQuery = (limit: number) => ({ queryKey: ['runs', 'recent', limit], queryFn: () => recentRuns(limit) });
export const runQuery = (id: string) => ({ queryKey: ['runs', 'one', id], queryFn: () => runById(id) });

export const newRunId = (): string => uuidFrom(crypto.getRandomValues(new Uint8Array(16)));

/** Saves a run typed by hand. Sent again with the same id, after an answer that was lost, it is still one run. */
export async function addRun(id: string, values: RunValues, edited: RunField[]): Promise<void> {
  const { error } = await supabase.from('runs').upsert({ id, ...values, edited, updated_at: new Date().toISOString() }, { onConflict: 'id' });
  if (error) throw new Error(error.message);
}

/** Changes one run. An update that finds no run is not an error by itself, so it is read back. */
async function update(id: string, change: Partial<RunValues> & { edited?: RunField[]; effort_skipped?: boolean }): Promise<void> {
  // Nothing in the database moves updated_at, so send it.
  const { data, error } = await supabase
    .from('runs')
    .update({ ...change, updated_at: new Date().toISOString() })
    .eq('id', id)
    .select('id')
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new Error(GONE);
}

export const changeRun = (id: string, change: Partial<RunValues>, edited: RunField[]): Promise<void> => update(id, { ...change, edited });

/** What an answer to "How hard was it?" changes: a number is yours from then on, null is Skip. */
export const effortChange = ({ edited }: Pick<Run, 'edited'>, effort: number | null): Partial<Pick<Run, 'effort' | 'edited' | 'effort_skipped'>> =>
  effort === null ? { effort_skipped: true } : { effort, edited: edited.includes('effort') ? edited : [...edited, 'effort'] };

export const saveEffort = (run: Pick<Run, 'id' | 'edited'>, effort: number | null): Promise<void> => update(run.id, effortChange(run, effort));

export async function deleteRun(id: string): Promise<void> {
  const { error } = await supabase.from('runs').delete().eq('id', id);
  if (error) throw new Error(error.message);
}
