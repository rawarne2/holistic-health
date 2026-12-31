import { distanceText, paceText, runTime, weightIn, type CoachSafety, type DistanceUnit } from '@hh/shared';

import { dayKey } from '@/lib/day';

export type Row = Record<string, unknown>;

/** One table of the export. */
export type ExportSection = {
  table: string;
  /** What it is called in the file. */
  name: string;
  /** What it holds, written into the file. */
  about: string;
  /** The primary key: one column in every table. */
  key: string;
  /** The column that says whose row it is, or "table.column" of the table it belongs to. */
  owner: string;
  /** What to read when it is more than the table's own columns. */
  select?: string;
  /** The order of the rows in the file. */
  sort: string[];
  /** Columns with nothing in them for a person, besides the owner. */
  drop?: string[];
  /** Columns whose name in the database is not one for a person to read about themselves. */
  rename?: Record<string, string>;
};

const EXERCISE_NAME = '*, exercises(name)';
/** The key is named because favorites also reach foods through the items of a meal. */
const FAVORITE_FOOD_NAME = '*, foods!favorites_food_id_fkey(name)';

/**
 * Every table with a person's data. A new table goes here, or in LEFT_OUT with the reason; a test compares both with
 * the migrations. All columns are read, so a new column needs nothing unless its name should be another in the file.
 */
export const EXPORT_SECTIONS: readonly ExportSection[] = [
  {
    table: 'profiles',
    name: 'settings',
    about: 'Your settings, and when you allowed AI features.',
    key: 'id',
    owner: 'id',
    sort: ['created_at'],
  },
  {
    table: 'meal_logs',
    name: 'meals',
    about: 'Each meal you logged. Its foods are in meal_items.',
    key: 'id',
    owner: 'user_id',
    sort: ['eaten_at'],
  },
  {
    table: 'meal_items',
    name: 'meal_items',
    about: 'The foods in your meals. meal_log_id is the id of the meal, amount is in basis_unit, and the numbers are for that amount.',
    key: 'id',
    owner: 'user_id',
    sort: ['created_at', 'meal_log_id', 'position'],
  },
  {
    table: 'foods',
    name: 'foods_you_added',
    about: 'Foods you added yourself or from a label. The numbers are per 100 g or ml.',
    key: 'id',
    owner: 'owner_id',
    sort: ['created_at'],
    drop: ['search_text'],
  },
  {
    table: 'food_portions',
    name: 'portions_of_foods_you_added',
    about: 'Named portions of the foods you added. food_id is the id of the food.',
    key: 'id',
    owner: 'foods.owner_id',
    select: '*, foods!inner(owner_id)',
    sort: ['food_id', 'position'],
  },
  {
    table: 'food_nutrients',
    name: 'vitamins_and_minerals_of_foods_you_added',
    about:
      'Vitamins and minerals of the foods you added, per 100 g or ml. food_id is the id of the food, and each name ends with its unit. One that is not there is unknown, not zero.',
    key: 'food_id',
    owner: 'foods.owner_id',
    select: '*, foods!inner(owner_id)',
    sort: ['food_id'],
  },
  {
    table: 'favorites',
    name: 'favorites',
    about: 'Foods and meals you marked as favorites. A food has a food_name; the foods of a meal are in favorite_meal_items.',
    key: 'id',
    owner: 'user_id',
    select: FAVORITE_FOOD_NAME,
    sort: ['created_at'],
  },
  {
    table: 'favorite_items',
    name: 'favorite_meal_items',
    about: 'The foods in your favorite meals, as they were when you marked the meal. favorite_id is the id of the favorite.',
    key: 'id',
    owner: 'user_id',
    sort: ['favorite_id', 'position'],
  },
  {
    table: 'workouts',
    name: 'workouts',
    about: 'Each workout you logged. Its sets are in workout_sets.',
    key: 'id',
    owner: 'user_id',
    sort: ['started_at'],
  },
  {
    table: 'workout_sets',
    name: 'workout_sets',
    about: 'The sets of your workouts, in the units you logged. workout_id is the id of the workout, and positions count from 0.',
    key: 'id',
    owner: 'user_id',
    select: EXERCISE_NAME,
    sort: ['workout_id', 'exercise_position', 'set_position'],
  },
  {
    table: 'exercises',
    name: 'exercises_you_added',
    about: 'Exercises you added yourself.',
    key: 'id',
    owner: 'owner_id',
    sort: ['created_at'],
    drop: ['search_text'],
  },
  {
    table: 'runs',
    name: 'runs',
    about:
      'Each run you logged. Distances are in meters and times in seconds. splits holds the time of each mile or kilometer (split_unit), and edited names what you typed or changed yourself.',
    key: 'id',
    owner: 'user_id',
    sort: ['started_at'],
  },
  {
    table: 'run_sources',
    name: 'run_sources',
    about: 'Where imported runs came from. run_id is the id of the run. One without a run is a run you deleted.',
    key: 'id',
    owner: 'user_id',
    sort: ['created_at'],
  },
  {
    table: 'body_weights',
    name: 'body_weights',
    about: 'Body weights you logged, by day. They are stored in kilograms.',
    key: 'id',
    owner: 'user_id',
    sort: ['day'],
  },
  {
    table: 'daily_targets',
    name: 'daily_targets',
    about: 'Your daily targets from each day you set them, and the answers they were worked out from.',
    key: 'id',
    owner: 'user_id',
    sort: ['effective_from'],
  },
  {
    table: 'target_suggestions',
    name: 'target_suggestions',
    about: 'Changes to your targets the weekly review suggested, and what you decided.',
    key: 'id',
    owner: 'user_id',
    sort: ['week_start'],
  },
  {
    table: 'training_plans',
    name: 'weekly_plans',
    about: 'Each version of your weekly plan, and the day it started on.',
    key: 'id',
    owner: 'user_id',
    sort: ['effective_from'],
  },
  {
    table: 'training_plan_sessions',
    name: 'weekly_plan_sessions',
    about: 'What is on each day of a plan. plan_id is the id of the plan, and weekday 1 is Monday.',
    key: 'id',
    owner: 'user_id',
    sort: ['plan_id', 'weekday', 'position'],
  },
  {
    table: 'training_plan_exercises',
    name: 'weekly_plan_exercises',
    about: 'The exercises of a planned workout. session_id is the id of the session.',
    key: 'id',
    owner: 'user_id',
    select: EXERCISE_NAME,
    sort: ['session_id', 'position'],
  },
  {
    table: 'training_plan_changes',
    name: 'weekly_plan_changes',
    about: 'Planned sessions you moved to another day, or took out for one week (moved_to is then empty).',
    key: 'id',
    owner: 'user_id',
    sort: ['date'],
  },
  {
    table: 'race_plans',
    name: 'dated_plans',
    about: 'Plans with a session for each date, such as up to a race. race_m is the distance of the race in meters.',
    key: 'id',
    owner: 'user_id',
    sort: ['starts_on'],
  },
  {
    table: 'race_plan_sessions',
    name: 'dated_plan_sessions',
    about: 'What is on each date of a dated plan. plan_id is the id of the plan.',
    key: 'id',
    owner: 'user_id',
    sort: ['plan_id', 'date', 'position'],
  },
  {
    table: 'race_plan_exercises',
    name: 'dated_plan_exercises',
    about: 'The exercises of a workout in a dated plan. session_id is the id of the session.',
    key: 'id',
    owner: 'user_id',
    select: EXERCISE_NAME,
    sort: ['session_id', 'position'],
  },
  {
    table: 'check_ins',
    name: 'check_ins',
    about: 'The check-in questions the app asked, and your answers.',
    key: 'id',
    owner: 'user_id',
    sort: ['asked_on'],
  },
  {
    table: 'coach_messages',
    name: 'coach_chat',
    about:
      'Your chat with the coach. fixed_reply_about is filled in on a message that got a reply written in advance, and on that reply, with what the reply is about.',
    key: 'id',
    owner: 'user_id',
    sort: ['created_at'],
    rename: { safety: 'fixed_reply_about' },
  },
  {
    table: 'coach_state',
    name: 'coach_quiet_time',
    about: 'The last time the app went quiet about food and weight for 24 hours, because of something in your chat with the coach.',
    key: 'user_id',
    owner: 'user_id',
    sort: [],
    rename: { eating_concern_at: 'quiet_about_food_and_weight_from' },
  },
  {
    table: 'captures',
    name: 'read_by_ai',
    about:
      'What the AI read for you: the text you typed, whether there was a photo (it is not kept), what the AI answered, and what you saved. Times inside draft, matches and saved are as they were stored.',
    key: 'id',
    owner: 'user_id',
    sort: ['created_at'],
  },
  {
    table: 'ai_usage',
    name: 'ai_requests',
    about: 'The kind, size and list price of each AI request. You are not charged this.',
    key: 'id',
    owner: 'user_id',
    sort: ['created_at'],
  },
];

/** Tables that are not exported, each with the reason. */
export const LEFT_OUT: Readonly<Record<string, string>> = {
  barcode_lookups: 'Only the times of your barcode lookups of about the last day, to limit how many there are. Not which barcodes. The app cannot read it.',
  barcode_misses: 'Barcodes that Open Food Facts did not know. Nothing in it says who looked them up.',
};

/**
 * What each fixed reply of the coach is about. The export has these and not the marks in the database, which would
 * read as a judgement of the person. There is one for each mark, so nothing is lost.
 */
export const FIXED_REPLY_ABOUT: Record<CoachSafety, string> = {
  emergency: 'getting help right away',
  self_harm: 'someone to talk to',
  eating_concern: 'support with food',
  pain: 'pain',
  illness: 'rest while unwell',
  long_fast: 'long fasts',
  compensation: 'keeping to usual meals and training',
  no_food: 'having something to eat first',
};

/**
 * Reads every row in pages that start after the last key read, so rows added or deleted meanwhile move nothing. It
 * goes on until a page is empty: a short page may only mean that the server returns fewer rows at once.
 */
export async function allRows(key: string, page: (after: string | number | null) => Promise<Row[]>): Promise<Row[]> {
  const rows: Row[] = [];
  let after: string | number | null = null;
  for (let next = await page(after); next.length > 0; next = await page(after)) {
    const last = next.at(-1)![key] as string | number;
    if (last === after) throw new Error('Could not read all of your data.');
    rows.push(...next);
    after = last;
  }
  return rows;
}

const two = (value: number) => String(value).padStart(2, '0');
const clock = (date: Date) => `${two(date.getHours())}:${two(date.getMinutes())}`;

/** A time as this phone's clock shows it, with the distance from UTC: "2026-12-30T08:05:09-05:00". */
export function localStamp(iso: string): string {
  const date = new Date(iso);
  const offset = -date.getTimezoneOffset();
  const distance = `${two(Math.floor(Math.abs(offset) / 60))}:${two(Math.abs(offset) % 60)}`;
  return `${dayKey(date)}T${clock(date)}:${two(date.getSeconds())}${offset < 0 ? '-' : '+'}${distance}`;
}

/** The name of an exercise that was read along with a row, or null. */
const exerciseName = (row: Row) => (row.exercises as { name: string } | null | undefined)?.name ?? null;

/** A row as it goes in the file. */
export function shapeRow({ owner, drop = [], rename = {}, select }: ExportSection, row: Row): Row {
  const shaped: Row = {};
  for (const [column, value] of Object.entries(row)) {
    // The owner is the account at the top of the file. A joined table is only there to find the row, or for its name.
    if (column === owner || drop.includes(column) || column === 'foods' || column === 'exercises') continue;
    const isTime = column.endsWith('_at') && typeof value === 'string';
    const isMark = column === 'safety' && value !== null;
    shaped[rename[column] ?? column] = isTime
      ? localStamp(value)
      : isMark
        ? (FIXED_REPLY_ABOUT[value as CoachSafety] ?? 'something else')
        : value;
  }
  if (select === EXERCISE_NAME) return { ...shaped, exercise_name: exerciseName(row) };
  if (select === FAVORITE_FOOD_NAME) return { ...shaped, food_name: (row.foods as { name: string } | null | undefined)?.name ?? null };
  return shaped;
}

function compare(a: unknown, b: unknown): number {
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  const [left, right] = [String(a ?? ''), String(b ?? '')];
  return left < right ? -1 : left > right ? 1 : 0;
}

const sortedBy = (rows: readonly Row[], columns: readonly string[]): Row[] =>
  [...rows].sort((a, b) => columns.reduce((order, column) => order || compare(a[column], b[column]), 0));

/** The whole export. `rows` holds what was read from each table, by table name. */
export function exportJson({ account, rows, now }: { account: Row; rows: Record<string, Row[]>; now: Date }): string {
  const sections = EXPORT_SECTIONS.map((section) => [
    section.name,
    sortedBy(rows[section.table] ?? [], section.sort).map((row) => shapeRow(section, row)),
  ]);
  const about = {
    what: 'Everything Holistic Health keeps in your account, except the pictures of nutrition labels, your password and the times of your latest barcode lookups.',
    made_at: localStamp(now.toISOString()),
    time_zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    times: 'Times are in the time zone of the phone that made this file. Days are the days you logged them on.',
    sections: Object.fromEntries(EXPORT_SECTIONS.map(({ name, about: text }) => [name, text])),
  };
  return JSON.stringify({ about, account, ...Object.fromEntries(sections) }, null, 2);
}

type Cell = string | number | null | undefined;

/**
 * A spreadsheet runs a cell that starts with = + - or @ as a formula. Some split on semicolons or tabs, and then the
 * quotes around a cell do not hold it together, so the same goes for what follows one of those inside the text.
 */
const FORMULA = /(^|[;\t\r\n])([\s"]*)(?=[=+\-@])/g;

/** The text with an apostrophe before anything that could run. */
const safeText = (text: string) => text.replace(FORMULA, "$1$2'").replace(/^(?=[\t\r\n])/, "'");

function csvCell(value: Cell): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number') return String(value);
  const safe = safeText(value);
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/** A CSV file. The mark in front tells Excel that the letters are UTF-8. */
export function toCsv(header: string[], lines: Cell[][]): string {
  return `\uFEFF${[header, ...lines].map((line) => `${line.map(csvCell).join(',')}\r\n`).join('')}`;
}

const FOOD_COLUMNS = [
  'detail',
  'brand',
  'amount',
  'basis_unit',
  'portion_label',
  'entered_as',
  'kcal',
  'protein_g',
  'carbs_g',
  'fat_g',
  'fiber_g',
  'sugar_g',
  'sat_fat_g',
  'sodium_mg',
  'numbers_from',
];

/** Each child next to its parent: parents in order of `time`, children in order of `positions`. */
function withParents(parents: Row[], time: string, children: Row[], link: string, positions: string[]): { parent: Row; at: Date; child: Row }[] {
  const byParent = new Map<unknown, Row[]>();
  for (const child of sortedBy(children, positions)) {
    const siblings = byParent.get(child[link]);
    if (siblings) siblings.push(child);
    else byParent.set(child[link], [child]);
  }
  return sortedBy(parents, [time]).flatMap((parent) =>
    (byParent.get(parent.id) ?? []).map((child) => ({ parent, at: new Date(String(parent[time])), child })),
  );
}

export function foodCsv(meals: Row[], items: Row[]): string {
  return toCsv(
    ['day', 'time', 'meal', 'food', ...FOOD_COLUMNS.map((column) => (column === 'basis_unit' ? 'unit' : column)), 'meal_note'],
    withParents(meals, 'eaten_at', items, 'meal_log_id', ['position']).map(({ parent, at, child }) => [
      dayKey(at),
      clock(at),
      parent.meal_type as Cell,
      child.name as Cell,
      ...FOOD_COLUMNS.map((column) => child[column] as Cell),
      parent.note as Cell,
    ]),
  );
}

export function workoutsCsv(workouts: Row[], sets: Row[]): string {
  return toCsv(
    ['day', 'start_time', 'workout', 'exercise', 'set', 'warm_up', 'reps', 'weight', 'weight_unit', 'seconds', 'distance', 'distance_unit'],
    withParents(workouts, 'started_at', sets, 'workout_id', ['exercise_position', 'set_position']).map(({ parent, at, child }) => [
      dayKey(at),
      clock(at),
      parent.name as Cell,
      exerciseName(child),
      Number(child.set_position) + 1,
      child.is_warmup ? 'yes' : 'no',
      child.reps as Cell,
      child.weight as Cell,
      // Every set has a unit in the database, also one without a weight.
      child.weight === null ? null : (child.weight_unit as Cell),
      child.seconds as Cell,
      child.distance as Cell,
      child.distance === null ? null : (child.distance_unit as Cell),
    ]),
  );
}

export function runsCsv(runs: Row[]): string {
  return toCsv(
    [
      'day',
      'start_time',
      'distance_mi',
      'distance_km',
      'time',
      'pace_per_mi',
      'pace_per_km',
      'kind',
      'effort',
      'average_heart_rate',
      'highest_heart_rate',
      'climb_m',
      'indoor',
      'note',
    ],
    sortedBy(runs, ['started_at']).map((run) => {
      const at = new Date(String(run.started_at));
      const [meters, seconds] = [Number(run.distance_m), Number(run.seconds)];
      // The unit is in the column's name.
      const distance = (unit: DistanceUnit) => Number.parseFloat(distanceText(meters, unit));
      const pace = (unit: DistanceUnit) => paceText(meters, seconds, unit).replace(` /${unit}`, '');
      return [
        dayKey(at),
        clock(at),
        distance('mi'),
        distance('km'),
        runTime(seconds),
        pace('mi'),
        pace('km'),
        run.kind as Cell,
        run.effort as Cell,
        run.avg_hr as Cell,
        run.max_hr as Cell,
        run.climb_m as Cell,
        run.indoor === null ? null : run.indoor ? 'yes' : 'no',
        run.note as Cell,
      ];
    }),
  );
}

export function weightCsv(weights: Row[]): string {
  return toCsv(
    ['day', 'weight_lb', 'weight_kg'],
    sortedBy(weights, ['day']).map(({ day, weight_kg }) => [day as Cell, weightIn(Number(weight_kg), 'lb'), weightIn(Number(weight_kg), 'kg')]),
  );
}

export type ExportKind = 'everything' | 'food' | 'workouts' | 'runs' | 'body-weight';

export const exportFileName = (kind: ExportKind, now: Date): string =>
  `holistic-health-${kind}-${dayKey(now)}.${kind === 'everything' ? 'json' : 'csv'}`;
