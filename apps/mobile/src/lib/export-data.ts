import {
  allRows,
  EXPORT_SECTIONS,
  exportJson,
  foodCsv,
  runsCsv,
  weightCsv,
  workoutsCsv,
  type ExportKind,
  type ExportSection,
  type Row,
} from '@/lib/export-logic';
import { supabase } from '@/lib/supabase';

/** The API returns at most this many rows at once. */
const PAGE = 1000;

/** Every row of one table that belongs to this account, read through your own sign-in and row-level security. */
function ownRows({ table, key, owner, select = '*' }: ExportSection, userId: string): Promise<Row[]> {
  return allRows(key, async (after) => {
    // Shared foods and exercises can be read too, so the owner is asked for as well.
    const own = supabase.from(table).select(select).eq(owner, userId);
    const { data, error } = await (after === null ? own : own.gt(key, after)).order(key).limit(PAGE);
    if (error) throw new Error(error.message);
    return data as unknown as Row[];
  });
}

/** The tables each spreadsheet is made of. The full file has all of them. */
const TABLES: Record<Exclude<ExportKind, 'everything'>, string[]> = {
  food: ['meal_logs', 'meal_items'],
  workouts: ['workouts', 'workout_sets'],
  runs: ['runs'],
  'body-weight': ['body_weights'],
};

/** Reads your data and returns the text of the file. Throws if any of it cannot be read, so no file is ever partial. */
export async function exportText(kind: ExportKind, now: Date): Promise<string> {
  const { data } = await supabase.auth.getSession();
  const user = data.session?.user;
  if (!user) throw new Error('Please sign in again.');

  const wanted = kind === 'everything' ? EXPORT_SECTIONS : EXPORT_SECTIONS.filter(({ table }) => TABLES[kind].includes(table));
  const rows = Object.fromEntries(
    await Promise.all(wanted.map(async (section) => [section.table, await ownRows(section, user.id)] as const)),
  );
  const of = (table: string) => rows[table] ?? [];
  if (kind === 'food') return foodCsv(of('meal_logs'), of('meal_items'));
  if (kind === 'workouts') return workoutsCsv(of('workouts'), of('workout_sets'));
  if (kind === 'runs') return runsCsv(of('runs'));
  if (kind === 'body-weight') return weightCsv(of('body_weights'));
  return exportJson({ account: { id: user.id, email: user.email ?? null, created_at: user.created_at }, rows, now });
}
