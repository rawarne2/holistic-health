import { calculateTargets, type TargetAnswers } from '@hh/shared';
import { describe, expect, it } from '@jest/globals';

import type { DailyTargets } from './targets';
import {
  answersFrom,
  chooseGoal,
  emptyForm,
  formFromTargets,
  isCustom,
  macroSumText,
  numbersText,
  paceText,
  problemText,
  readNumbers,
  rowsAfterSave,
  switchUnits,
  targetsRow,
  typeMeasure,
  typeNumber,
  workedOut,
  type TargetsForm,
} from './targets-form';

const day = '2026-12-23';

/** Every answer given, in pounds and feet: 5 ft 11 in, 176 lb, losing 1 lb a week. */
function filledIn(): TargetsForm {
  let form = chooseGoal(emptyForm('imperial'), 'lose');
  form = { ...form, sex: 'male', birthDate: '1990-06-15', activity: 'moderate' };
  form = typeMeasure(form, 'feet', '5');
  form = typeMeasure(form, 'inches', '11');
  return typeMeasure(form, 'lb', '176');
}

const row: DailyTargets = {
  effective_from: '2026-12-01',
  kcal: 2400,
  protein_g: 170,
  carbs_g: 250,
  fat_g: 80,
  is_custom: true,
  sex: 'male',
  birth_date: '1990-06-15',
  height_cm: 180.47,
  weight_kg: 79.83225712,
  activity: 'moderate',
  goal: 'gain',
  weekly_lb: 0.5,
};

/** 36 on `day`: resting burn 1750, maintenance 2712.5. */
const man: TargetAnswers = {
  sex: 'male',
  birthDate: '1990-06-15',
  heightCm: 180,
  weightKg: 80,
  activity: 'moderate',
  goal: 'lose',
  weeklyLb: 1,
};

/** 40 on `day`: maintenance 1584. */
const woman: TargetAnswers = {
  sex: 'female',
  birthDate: '1986-01-10',
  heightCm: 165,
  weightKg: 65,
  activity: 'sedentary',
  goal: 'lose',
  weeklyLb: 1.5,
};

const linesFor = (answers: TargetAnswers) => workedOut(calculateTargets(answers, day), answers);

describe('answersFrom', () => {
  it('is null for an empty form', () => {
    expect(answersFrom(emptyForm('imperial'))).toBeNull();
  });

  it('reads a complete imperial form in metric', () => {
    const answers = answersFrom(filledIn());
    expect(answers).toMatchObject({ sex: 'male', birthDate: '1990-06-15', activity: 'moderate', goal: 'lose', weeklyLb: 1 });
    expect(answers?.heightCm).toBeCloseTo(180.34, 5);
    expect(answers?.weightKg).toBeCloseTo(79.83, 2);
  });

  it('is null until each answer is given', () => {
    for (const missing of ['goal', 'sex', 'birthDate', 'activity'] as const) {
      expect(answersFrom({ ...filledIn(), [missing]: null })).toBeNull();
    }
    expect(answersFrom(typeMeasure(filledIn(), 'feet', ''))).toBeNull();
    expect(answersFrom(typeMeasure(filledIn(), 'lb', ''))).toBeNull();
  });

  it('is null for a height or weight it cannot read', () => {
    expect(answersFrom(typeMeasure(filledIn(), 'lb', 'abc'))).toBeNull();
    expect(answersFrom(typeMeasure(filledIn(), 'inches', '12'))).toBeNull();
  });

  it('reads blank inches as 0', () => {
    expect(answersFrom(typeMeasure(filledIn(), 'inches', ''))?.heightCm).toBeCloseTo(152.4, 5);
  });

  it('accepts a decimal point or a decimal comma', () => {
    expect(answersFrom(typeMeasure(filledIn(), 'kg', '79.5'))?.weightKg).toBe(79.5);
    expect(answersFrom(typeMeasure(filledIn(), 'kg', '79,5'))?.weightKg).toBe(79.5);
  });
});

describe('switchUnits', () => {
  it('shows the same height and weight in the other units', () => {
    expect(switchUnits(filledIn(), 'metric')).toMatchObject({ units: 'metric', text: { cm: '180.3', kg: '79.8' } });
  });

  it('leaves what was typed, and the answers, as they were after switching back', () => {
    const form = typeMeasure(filledIn(), 'lb', '176.25');
    const back = switchUnits(switchUnits(form, 'metric'), 'imperial');
    expect(back.text).toMatchObject({ feet: '5', inches: '11', lb: '176.25' });
    expect(answersFrom(back)).toEqual(answersFrom(form));
  });
});

describe('formFromTargets', () => {
  it('gives back the saved answers exactly, in either units', () => {
    const saved = {
      sex: 'male',
      birthDate: '1990-06-15',
      heightCm: 180.47,
      weightKg: 79.83225712,
      activity: 'moderate',
      goal: 'gain',
      weeklyLb: 0.5,
    };
    expect(answersFrom(formFromTargets(row, 'imperial'))).toEqual(saved);
    expect(answersFrom(formFromTargets(row, 'metric'))).toEqual(saved);
  });

  it('keeps the saved weight when a field reports the text it already shows', () => {
    const form = formFromTargets(row, 'metric');
    expect(form.text.kg).toBe('79.8');
    expect(answersFrom(typeMeasure(form, 'kg', '79.8'))?.weightKg).toBe(79.83225712);
    expect(answersFrom(typeMeasure(form, 'kg', '79.9'))?.weightKg).toBe(79.9);
  });

  it('keeps hand-edited numbers, and leaves the others to be calculated', () => {
    expect(formFromTargets(row, 'imperial').edited).toEqual({ kcal: '2400', protein_g: '170', carbs_g: '250', fat_g: '80' });
    expect(formFromTargets({ ...row, is_custom: false }, 'imperial').edited).toBeNull();
  });
});

describe('chooseGoal', () => {
  it('starts each goal at a pace it allows', () => {
    const form = emptyForm('imperial');
    expect(chooseGoal(form, 'lose').weeklyLb).toBe(1);
    expect(chooseGoal(form, 'gain').weeklyLb).toBe(0.25);
    expect(chooseGoal(form, 'maintain').weeklyLb).toBe(0);
  });

  it('keeps the pace when the chosen goal is tapped again', () => {
    const form = { ...chooseGoal(emptyForm('imperial'), 'lose'), weeklyLb: 1.5 };
    expect(chooseGoal(form, 'lose').weeklyLb).toBe(1.5);
  });
});

describe('paceText', () => {
  it('names the pace in the chosen units', () => {
    const paces = [0.25, 0.5, 1, 1.5];
    expect(paces.map((lb) => paceText(lb, 'imperial'))).toEqual(['0.25 lb a week', '0.5 lb a week', '1 lb a week', '1.5 lb a week']);
    expect(paces.map((lb) => paceText(lb, 'metric'))).toEqual(['0.11 kg a week', '0.23 kg a week', '0.45 kg a week', '0.68 kg a week']);
  });
});

describe('problemText', () => {
  it('says nothing about a form that is empty, half done or fine', () => {
    expect(problemText(emptyForm('imperial'), day)).toBeNull();
    expect(problemText(typeMeasure(emptyForm('imperial'), 'feet', '5'), day)).toBeNull();
    expect(problemText(filledIn(), day)).toBeNull();
  });

  it('points at a height or weight that is unreadable or out of range', () => {
    expect(problemText(typeMeasure(filledIn(), 'inches', '14'), day)).toBe('Check your height.');
    expect(problemText(typeMeasure(filledIn(), 'feet', '9'), day)).toBe('Check your height.');
    expect(problemText(typeMeasure(filledIn(), 'lb', 'abc'), day)).toBe('Check your weight.');
    expect(problemText(typeMeasure(filledIn(), 'lb', '20'), day)).toBe('Check your weight.');
  });

  it('speaks up before the other answers are in', () => {
    const empty = emptyForm('metric');
    expect(problemText({ ...empty, birthDate: '2008-12-24' }, day)).toBe('Daily targets are for adults 18 and over.');
    expect(problemText(typeMeasure(empty, 'cm', '18'), day)).toBe('Check your height.');
    expect(problemText(typeMeasure(empty, 'kg', '7'), day)).toBe('Check your weight.');
  });

  it('puts the age message before the others', () => {
    const child = { ...typeMeasure(emptyForm('imperial'), 'lb', 'abc'), birthDate: '2008-12-24' };
    expect(problemText(child, day)).toBe('Daily targets are for adults 18 and over.');
  });

  it('keeps quiet about a height or weight that is still being typed', () => {
    const typing = true;
    for (const cm of ['1', '18', '180']) {
      expect(problemText(typeMeasure(switchUnits(filledIn(), 'metric'), 'cm', cm), day, typing)).toBeNull();
    }
    for (const lb of ['1', '12', '120', 'abc']) {
      expect(problemText(typeMeasure(filledIn(), 'lb', lb), day, typing)).toBeNull();
    }
    expect(problemText({ ...filledIn(), birthDate: '2008-12-24' }, day, typing)).toBe(
      'Daily targets are for adults 18 and over.',
    );
  });

  it('turns away anyone under 18', () => {
    expect(problemText({ ...filledIn(), birthDate: '2008-12-24' }, day)).toBe('Daily targets are for adults 18 and over.');
    expect(problemText({ ...filledIn(), birthDate: '2008-12-23' }, day)).toBeNull();
  });

  it('does not offer losing below the usual weight range', () => {
    const light = typeMeasure(filledIn(), 'lb', '120');
    expect(problemText(light, day)).toBe(
      "Your weight is already below the usual range for your height, so losing isn't available here. A doctor or dietitian can help.",
    );
    expect(problemText(chooseGoal(light, 'maintain'), day)).toBeNull();
  });
});

describe('typeNumber', () => {
  const calculated = { kcal: 2210, protein_g: 160, carbs_g: 225, fat_g: 75 };

  it('starts an edit from the calculated numbers', () => {
    expect(typeNumber(filledIn(), calculated, 'protein_g', '180').edited).toEqual({
      ...numbersText(calculated),
      protein_g: '180',
    });
  });

  it('is not an edit when the text is the one shown, or is typed back to it', () => {
    const form = filledIn();
    expect(typeNumber(form, calculated, 'kcal', '2210')).toBe(form);
    const edited = typeNumber(form, calculated, 'kcal', '221');
    expect(typeNumber(edited, calculated, 'kcal', '2210').edited).toBeNull();
  });
});

describe('readNumbers', () => {
  const text = { kcal: '2350', protein_g: '160', carbs_g: '270', fat_g: '80' };
  const error = (change: Partial<typeof text>, sex: 'male' | 'female' | 'unspecified' = 'male') =>
    readNumbers({ ...text, ...change }, sex).error;

  it('reads the four numbers', () => {
    expect(readNumbers({ ...text, kcal: '2,350' }, 'male')).toEqual({
      numbers: { kcal: 2350, protein_g: 160, carbs_g: 270, fat_g: 80 },
      error: null,
    });
    expect(error({ carbs_g: '0' })).toBeNull();
  });

  it('names a number that is empty or unreadable', () => {
    expect(readNumbers({ ...text, kcal: '' }, 'male')).toEqual({ numbers: null, error: 'Enter a number for calories.' });
    expect(error({ protein_g: 'abc' })).toBe('Enter a number for protein.');
    expect(error({ carbs_g: '' })).toBe('Enter a number for carbs.');
    expect(error({ fat_g: '-5' })).toBe('Enter a number for fat.');
  });

  it('holds the numbers to what can be saved', () => {
    expect(error({ kcal: '1499' })).toBe('The lowest this app will set is 1,500 kcal a day.');
    expect(error({ kcal: '1499' }, 'unspecified')).toBe('The lowest this app will set is 1,500 kcal a day.');
    expect(error({ kcal: '1199' }, 'female')).toBe('The lowest this app will set is 1,200 kcal a day.');
    expect(error({ kcal: '1200' }, 'female')).toBeNull();
    expect(error({ kcal: '10000' })).toBeNull();
    expect(error({ kcal: '10001' })).toBe('The highest this app will set is 10,000 kcal a day.');
    expect(error({ fat_g: '2000' })).toBeNull();
    expect(error({ fat_g: '2001' })).toBe('The highest this app will set for fat is 2,000 g a day.');
  });
});

describe('targetsRow', () => {
  const calculated = calculateTargets(man, day);

  it('has exactly the columns that are saved', () => {
    // `calculated` carries restingKcal, maintenanceKcal and limits, which the database would reject.
    const saved = targetsRow(man, calculated, calculated, day);
    expect(Object.keys(saved).sort()).toEqual(Object.keys(row).sort());
    expect(saved).toEqual({
      effective_from: day,
      kcal: 2210,
      protein_g: 160,
      carbs_g: 225,
      fat_g: 75,
      is_custom: false,
      sex: 'male',
      birth_date: '1990-06-15',
      height_cm: 180,
      weight_kg: 80,
      activity: 'moderate',
      goal: 'lose',
      weekly_lb: 1,
    });
  });

  it('saves the numbers shown, marked custom when they differ from the calculated ones', () => {
    const shown = { kcal: 2300, protein_g: 160, carbs_g: 225, fat_g: 75 };
    expect(targetsRow(man, shown, calculated, day)).toMatchObject({ kcal: 2300, is_custom: true });
    expect(isCustom({ ...shown, kcal: 2210 }, calculated)).toBe(false);
  });
});

describe('rowsAfterSave', () => {
  it('replaces the same day, keeps earlier days and drops later ones', () => {
    const on = (effective_from: string): DailyTargets => ({ ...row, effective_from });
    const saved = { ...on('2026-12-23'), kcal: 2000 };
    // A row dated tomorrow comes from saving further east, before flying west.
    const before = [on('2026-12-24'), on('2026-12-23'), on('2026-12-01')];
    expect(rowsAfterSave(before, saved)).toEqual([saved, on('2026-12-01')]);
  });
});

describe('macroSumText', () => {
  it('speaks up only when the macros are more than 50 kcal from the calories', () => {
    // 4 x 160 + 4 x 225 + 9 x 75 = 2215
    const macros = { protein_g: 160, carbs_g: 225, fat_g: 75 };
    expect(macroSumText({ ...macros, kcal: 2265 })).toBeNull();
    expect(macroSumText({ ...macros, kcal: 2165 })).toBeNull();
    expect(macroSumText({ ...macros, kcal: 2266 })).toBe('Your protein, carbs and fat add up to 2,215 kcal, not 2,266.');
  });
});

describe('workedOut', () => {
  it('goes from resting burn to the macros', () => {
    expect(linesFor(man)).toEqual([
      'Resting burn: 1,750 kcal a day.',
      'Maintenance, with your activity: 2,713 kcal a day.',
      'To lose weight: 500 kcal a day less.',
      'Calories: 2,210 kcal a day.',
      'Protein: 160 g, from 2 g per kg of body weight.',
      'Fat: 75 g, from 30% of calories.',
      'Carbs: 225 g, from the calories left.',
    ]);
  });

  it('says first when the numbers shown were changed by hand', () => {
    const calculated = calculateTargets(man, day);
    expect(workedOut(calculated, man, true)).toEqual([
      'These are the calculated numbers, before your changes.',
      ...workedOut(calculated, man),
    ]);
  });

  it('explains maintaining and gaining', () => {
    expect(linesFor({ ...man, goal: 'maintain', weeklyLb: 0 })).toContain('To maintain your weight: no change.');
    const gain = linesFor({ ...man, goal: 'gain', weeklyLb: 0.25 });
    expect(gain).toContain('To gain weight: 125 kcal a day more.');
    expect(gain).toContain('Protein: 130 g, from 1.6 g per kg of body weight.');
  });

  const cut = 'A cut is never more than 25% of maintenance.';
  const slower = 'So the pace will be slower than the one you picked.';

  it('names each limit on losing, and that the pace will be slower', () => {
    const floor = 'The target is never below 1,200 kcal a day.';
    expect(linesFor(woman)).toEqual(expect.arrayContaining([cut, floor, slower]));

    const cutOnly = linesFor({ ...woman, weightKg: 75 });
    expect(cutOnly).toEqual(expect.arrayContaining([cut, slower]));
    expect(cutOnly).not.toContain(floor);

    const floorOnly = linesFor({ ...woman, sex: 'unspecified', weeklyLb: 0.5 });
    expect(floorOnly).toEqual(expect.arrayContaining(['The target is never below 1,500 kcal a day.', slower]));
    expect(floorOnly).not.toContain(cut);
  });

  // Maintenance is 1,052, under the 1,200 floor.
  const small: TargetAnswers = { ...woman, birthDate: '1946-01-10', heightCm: 150, weightKg: 50 };

  it('does not promise a slower pace when the lowest target is what you already burn', () => {
    const lines = linesFor(small);
    expect(lines).toContain("The lowest target is about what you already burn, so your weight isn't expected to change.");
    expect(lines).not.toContain(slower);
  });

  it('names the floor without a pace when not losing', () => {
    const lines = linesFor({ ...small, goal: 'maintain', weeklyLb: 0 });
    expect(lines).toContain('The target is never below 1,200 kcal a day.');
    expect(lines.join(' ')).not.toMatch(/slower|expected to change/);
  });

  it('says when protein was held down', () => {
    expect(linesFor({ ...man, heightCm: 170, weightKg: 150, goal: 'maintain', weeklyLb: 0 })).toContain(
      'Protein: 140 g, less than 1.6 g per kg of body weight because of the limits for your height and calories.',
    );
  });
});
