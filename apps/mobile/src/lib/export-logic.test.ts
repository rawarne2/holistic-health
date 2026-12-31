import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { COACH_SAFETY } from '@hh/shared';
import { describe, expect, it } from '@jest/globals';

import {
  allRows,
  EXPORT_SECTIONS,
  exportFileName,
  exportJson,
  FIXED_REPLY_ABOUT,
  foodCsv,
  LEFT_OUT,
  localStamp,
  shapeRow,
  toCsv,
  runsCsv,
  weightCsv,
  workoutsCsv,
  type ExportSection,
  type Row,
} from './export-logic';

const section = (name: string): ExportSection => {
  const found = EXPORT_SECTIONS.find((one) => one.name === name);
  if (!found) throw new Error(`No section ${name}`);
  return found;
};

/** Every table the migrations leave behind, with its columns and their types, as written in the SQL. */
function tablesInMigrations(): Map<string, Map<string, string>> {
  const folder = join(__dirname, '../../../../supabase/migrations');
  const sql = readdirSync(folder)
    .filter((file) => file.endsWith('.sql'))
    .sort()
    .map((file) => readFileSync(join(folder, file), 'utf8').replace(/--.*$/gm, ''))
    .join('\n');
  const tables = new Map<string, Map<string, string>>();
  const statement = /\b(create(?: unlogged)? table(?: if not exists)?|drop table(?: if exists)?|alter table(?: if exists)?(?: only)?)\s+([\w."]+)([^;]*);/gi;
  for (const [, verb = '', rawName = '', body = ''] of sql.matchAll(statement)) {
    const name = rawName.replace(/"/g, '').replace(/^public\./, '');
    if (/^create/i.test(verb)) {
      const columns = [...body.matchAll(/^\s{2}(\w+)\s+(\w+)/gm)].map(([, column = '', type = '']) => [column, type] as const);
      tables.set(name, new Map(columns.filter(([column]) => !['constraint', 'check', 'primary', 'unique', 'foreign'].includes(column))));
    } else if (/^drop/i.test(verb)) {
      tables.delete(name);
    } else {
      for (const [, column = '', type = ''] of body.matchAll(/add column\s+(\w+)\s+(\w+)/gi)) tables.get(name)?.set(column, type);
    }
  }
  return tables;
}

describe('what is exported', () => {
  const tables = tablesInMigrations();

  it('reads the migrations', () => {
    expect(tables.size).toBeGreaterThanOrEqual(19);
    expect(tables.get('profiles')?.get('check_ins_on')).toBe('boolean');
  });

  it('covers every table: export a new one, or list it in LEFT_OUT with the reason', () => {
    const covered = [...EXPORT_SECTIONS.map(({ table }) => table), ...Object.keys(LEFT_OUT)];
    expect([...covered].sort()).toEqual([...tables.keys()].sort());
    for (const reason of Object.values(LEFT_OUT)) expect(reason.length).toBeGreaterThan(10);
  });

  it.each(EXPORT_SECTIONS.map((one) => [one.table, one] as const))('names real columns of %s', (table, one) => {
    const columns = tables.get(table)!;
    expect(columns.has(one.key)).toBe(true);
    for (const column of [...one.sort, ...(one.drop ?? []), ...Object.keys(one.rename ?? {})]) expect([...columns.keys()]).toContain(column);
    const [parent, column] = one.owner.includes('.') ? (one.owner.split('.') as [string, string]) : [table, one.owner];
    expect(tables.get(parent)!.has(column)).toBe(true);
  });

  it('can tell a time by its name, which is how times are made readable', () => {
    for (const columns of tables.values()) {
      for (const [column, type] of columns) expect({ column, time: type === 'timestamptz' }).toEqual({ column, time: column.endsWith('_at') });
    }
  });

  it('gives every section its own name and an explanation', () => {
    expect(new Set(EXPORT_SECTIONS.map(({ name }) => name)).size).toBe(EXPORT_SECTIONS.length);
    for (const { about } of EXPORT_SECTIONS) expect(about).toMatch(/\.$/);
  });
});

describe('allRows', () => {
  it('reads page after page, from the last row read, until there are no more', async () => {
    const stored = Array.from({ length: 2500 }, (_, i) => ({ id: i + 1 }));
    const asked: unknown[] = [];
    const rows = await allRows('id', async (after) => {
      asked.push(after);
      return stored.filter(({ id }) => after === null || id > Number(after)).slice(0, 1000);
    });
    expect(rows).toEqual(stored);
    expect(asked).toEqual([null, 1000, 2000, 2500]);
  });

  it('does not take a short page for the last one, since the server may allow fewer rows', async () => {
    const stored = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
    const rows = await allRows('id', async (after) => stored.filter(({ id }) => after === null || id > String(after)).slice(0, 2));
    expect(rows).toHaveLength(3);
  });

  it('stops with an error instead of going round forever', async () => {
    await expect(allRows('id', async () => [{ id: 1 }])).rejects.toThrow('Could not read');
  });
});

describe('localStamp', () => {
  // Tests run in New York.
  it('writes a time as it was on the clock, with its distance from UTC', () => {
    expect(localStamp('2026-12-30T13:05:09.123456+00:00')).toBe('2026-12-30T08:05:09-05:00');
    expect(localStamp('2026-07-01T02:00:00+00:00')).toBe('2026-06-30T22:00:00-04:00');
  });
});

describe('shapeRow', () => {
  it('leaves out ids that only repeat the account, and writes times locally', () => {
    expect(shapeRow(section('meals'), { id: 'm', user_id: 'me', eaten_at: '2026-12-30T13:00:00+00:00', note: null })).toEqual({
      id: 'm',
      eaten_at: '2026-12-30T08:00:00-05:00',
      note: null,
    });
  });

  it('puts the name of an exercise next to its id', () => {
    const row = shapeRow(section('workout_sets'), { id: 's', user_id: 'me', exercise_id: 'e', weight: 60, weight_unit: 'kg', exercises: { name: 'Bench press' } });
    expect(row).toEqual({ id: 's', exercise_id: 'e', weight: 60, weight_unit: 'kg', exercise_name: 'Bench press' });
  });

  it('puts the name of a favorite food next to its id, since a shared food is not in the file', () => {
    const meal = { id: 'a', user_id: 'me', food_id: null, meal_type: 'lunch', name: 'My usual', foods: null };
    expect(shapeRow(section('favorites'), meal)).toEqual({ id: 'a', food_id: null, meal_type: 'lunch', name: 'My usual', food_name: null });
    const food = { id: 'b', user_id: 'me', food_id: 'f', meal_type: null, name: null, foods: { name: 'Oats' } };
    expect(shapeRow(section('favorites'), food)).toEqual({ id: 'b', food_id: 'f', meal_type: null, name: null, food_name: 'Oats' });
  });

  it('drops the owner and the search index of a food, and the food joined to a portion', () => {
    expect(shapeRow(section('foods_you_added'), { id: 'f', owner_id: 'me', name: 'Soup', search_text: "'soup':1" })).toEqual({ id: 'f', name: 'Soup' });
    expect(shapeRow(section('portions_of_foods_you_added'), { id: 1, food_id: 'f', label: 'bowl', foods: { owner_id: 'me' } })).toEqual({
      id: 1,
      food_id: 'f',
      label: 'bowl',
    });
  });

  it('has the vitamins and minerals of the foods you added, and asks for no others', () => {
    const nutrients = section('vitamins_and_minerals_of_foods_you_added');
    expect(nutrients).toMatchObject({ table: 'food_nutrients', owner: 'foods.owner_id' });
    // Without the inner join the owner would not narrow the rows, and shared foods would come along.
    expect(nutrients.select).toContain('foods!inner(owner_id)');
    expect(shapeRow(nutrients, { food_id: 'f', per_100: { iron_mg: 2 }, foods: { owner_id: 'me' } })).toEqual({ food_id: 'f', per_100: { iron_mg: 2 } });
  });

  it('says what a fixed coach reply was about, and never what the person is', () => {
    const shaped = COACH_SAFETY.map((safety) => shapeRow(section('coach_chat'), { id: safety, content: 'x', safety }));
    for (const row of shaped) expect(row).not.toHaveProperty('safety');
    expect(new Set(shaped.map((row) => row.fixed_reply_about)).size).toBe(COACH_SAFETY.length);
    expect(Object.values(FIXED_REPLY_ABOUT).join(' ')).not.toMatch(/concern|harm|disorder|compensat|emergency|risk/i);
    expect(shapeRow(section('coach_chat'), { id: '1', safety: null })).toEqual({ id: '1', fixed_reply_about: null });
    // A mark added later still shows that there was one.
    expect(shapeRow(section('coach_chat'), { id: '1', safety: 'new_rule' })).toEqual({ id: '1', fixed_reply_about: 'something else' });
  });

  it('gives the time behind the quiet hours a name that says what the app did', () => {
    expect(shapeRow(section('coach_quiet_time'), { user_id: 'me', eating_concern_at: '2026-12-30T13:00:00+00:00' })).toEqual({
      quiet_about_food_and_weight_from: '2026-12-30T08:00:00-05:00',
    });
  });
});

const now = new Date('2026-12-30T17:00:00Z');

describe('exportJson', () => {
  const json = (rows: Record<string, Row[]>) =>
    JSON.parse(exportJson({ account: { id: 'me', email: 'a@example.com' }, rows, now })) as Record<string, any>;

  it('has a section for every table, in time order, and explains each', () => {
    const file = json({
      body_weights: [
        { id: 'b', user_id: 'me', day: '2026-12-02', weight_kg: 75 },
        { id: 'a', user_id: 'me', day: '2026-12-01', weight_kg: 75.0123 },
      ],
    });
    expect(Object.keys(file)).toEqual(['about', 'account', ...EXPORT_SECTIONS.map(({ name }) => name)]);
    expect(Object.keys(file.about.sections)).toEqual(EXPORT_SECTIONS.map(({ name }) => name));
    expect(file.about.made_at).toBe('2026-12-30T12:00:00-05:00');
    expect(file.about.time_zone).toBe('America/New_York');
    expect(file.account).toEqual({ id: 'me', email: 'a@example.com' });
    expect(file.body_weights).toEqual([
      { id: 'a', day: '2026-12-01', weight_kg: 75.0123 },
      { id: 'b', day: '2026-12-02', weight_kg: 75 },
    ]);
    expect(file.meals).toEqual([]);
  });

  it('sorts numbers as numbers', () => {
    const file = json({ meal_items: [10, 9].map((position) => ({ id: String(position), meal_log_id: 'm', position })) });
    expect(file.meal_items.map((row: Row) => row.position)).toEqual([9, 10]);
  });
});

describe('toCsv', () => {
  it('quotes commas, quotes and line breaks, and leaves nothing for an empty value', () => {
    expect(toCsv(['a', 'b'], [['x, y', 'say "hi"'], ['two\nlines', null]])).toBe('\uFEFFa,b\r\n"x, y","say ""hi"""\r\n"two\nlines",\r\n');
  });

  it.each(['=1+1', '+1', '-1', '@SUM(A1)', '\t=1', '\r=1', '\n=1'])('keeps a spreadsheet from running %j', (text) => {
    expect(toCsv(['a'], [[text]]).split('\r\n').slice(1).join('\r\n').replace(/^"/, '').startsWith("'")).toBe(true);
  });

  // Where Excel splits on semicolons, a quoted cell is still cut in two: the quote is not at the start of what it sees.
  it.each([
    ['Pasta;=1+1', "Pasta;'=1+1"],
    ['Pasta;  @SUM(A1)', "Pasta;  '@SUM(A1)"],
    ['  =1+1', "  '=1+1"],
    ['Pasta\t-1', "Pasta\t'-1"],
    ['Pasta\n+1', "Pasta\n'+1"],
    ['Pasta\r\n =1', "Pasta\r\n '=1"],
    ['a;=1;=2', "a;'=1;'=2"],
    ['Pasta;"=1+1"', `Pasta;"'=1+1"`],
  ])('keeps %j safe if a spreadsheet splits it', (typed, safe) => {
    const cell = toCsv(['a'], [[typed]]).slice('\uFEFFa\r\n'.length, -2);
    expect(cell.replace(/^"([^]*)"$/, '$1').replace(/""/g, '"')).toBe(safe);
  });

  it.each(['Rice; low-fat', 'Chin-up', 'Beans;peas', 'Half-and-half; 10% fat', 'a@b', '2 + 2 bars', 'x = y'])('keeps %j as typed', (typed) => {
    expect(toCsv(['a'], [[typed]])).toBe(`\uFEFFa\r\n${typed}\r\n`);
  });

  it('leaves numbers alone', () => {
    expect(toCsv(['a'], [[-1.5], [0]])).toBe('\uFEFFa\r\n-1.5\r\n0\r\n');
  });
});

describe('the spreadsheets', () => {
  it('lists food by local day and time, in the order of the meal', () => {
    const meals = [
      { id: 'late', eaten_at: '2026-12-30T01:30:00+00:00', meal_type: 'dinner', note: null },
      { id: 'early', eaten_at: '2026-12-29T13:05:00+00:00', meal_type: 'breakfast', note: 'at home' },
    ];
    const item = { detail: null, brand: null, amount: 100, basis_unit: 'g', portion_label: null, entered_as: 'as_sold', kcal: 50, protein_g: 1, carbs_g: 2, fat_g: 3 };
    const items = [
      { ...item, meal_log_id: 'late', position: 0, name: 'Rice' },
      { ...item, meal_log_id: 'early', position: 1, name: 'Milk', basis_unit: 'ml' },
      { ...item, meal_log_id: 'early', position: 0, name: '=Eggs' },
    ];
    const [header, ...lines] = foodCsv(meals, items).trim().split('\r\n');
    expect(header).toContain('day,time,meal,food');
    expect(lines.map((line) => line.split(',').slice(0, 4).join(','))).toEqual([
      "2026-12-29,08:05,breakfast,'=Eggs",
      '2026-12-29,08:05,breakfast,Milk',
      '2026-12-29,20:30,dinner,Rice',
    ]);
    expect(lines[1]).toContain('100,ml');
  });

  it('lists sets as logged, with a unit only next to a number', () => {
    const workouts = [{ id: 'w', started_at: '2026-12-29T13:05:00+00:00', name: 'Push' }];
    const set = { workout_id: 'w', is_warmup: false, reps: null, weight: null, weight_unit: 'lb', seconds: null, distance: null, distance_unit: 'mi' };
    const sets = [
      { ...set, exercise_position: 1, set_position: 0, seconds: 1200, distance: 3.1, distance_unit: 'km', exercises: { name: 'Run' } },
      { ...set, exercise_position: 0, set_position: 1, reps: 8, weight: 60, weight_unit: 'kg', exercises: { name: 'Bench press' } },
      { ...set, exercise_position: 0, set_position: 0, reps: 10, is_warmup: true, exercises: { name: 'Bench press' } },
    ];
    expect(workoutsCsv(workouts, sets)).toBe(
      '\uFEFFday,start_time,workout,exercise,set,warm_up,reps,weight,weight_unit,seconds,distance,distance_unit\r\n' +
        '2026-12-29,08:05,Push,Bench press,1,yes,10,,,,,\r\n' +
        '2026-12-29,08:05,Push,Bench press,2,no,8,60,kg,,,\r\n' +
        '2026-12-29,08:05,Push,Run,1,no,,,,1200,3.1,km\r\n',
    );
  });

  it('lists runs in both units, and leaves what is missing empty', () => {
    const run = {
      started_at: '2026-12-31T04:50:00Z', distance_m: 8207.65, seconds: 2540, kind: 'long', effort: 7, avg_hr: 152, max_hr: 171, climb_m: 26, indoor: false, note: 'Windy, cold',
    };
    const bare = { ...run, started_at: '2026-12-30T12:00:00Z', kind: 'easy', effort: null, avg_hr: null, max_hr: null, climb_m: null, indoor: null, note: null };
    expect(runsCsv([run, bare])).toBe(
      '\uFEFFday,start_time,distance_mi,distance_km,time,pace_per_mi,pace_per_km,kind,effort,average_heart_rate,highest_heart_rate,climb_m,indoor,note\r\n' +
        '2026-12-30,07:00,5.1,8.21,42:20,8:18,5:09,easy,,,,,,\r\n' +
        '2026-12-30,23:50,5.1,8.21,42:20,8:18,5:09,long,7,152,171,26,no,"Windy, cold"\r\n',
    );
  });

  it('lists body weight in both units, since only kilograms are stored', () => {
    expect(weightCsv([{ day: '2026-12-02', weight_kg: 74.9786 }, { day: '2026-12-01', weight_kg: 75 }])).toBe(
      '\uFEFFday,weight_lb,weight_kg\r\n2026-12-01,165.3,75\r\n2026-12-02,165.3,75\r\n',
    );
  });
});

describe('exportFileName', () => {
  it('says what it is and the local day', () => {
    const lateEvening = new Date('2026-12-31T03:00:00Z');
    expect(exportFileName('everything', lateEvening)).toBe('holistic-health-everything-2026-12-30.json');
    expect(exportFileName('body-weight', lateEvening)).toBe('holistic-health-body-weight-2026-12-30.csv');
  });
});
