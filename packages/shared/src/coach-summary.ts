/**
 * The facts the coach answers from, as text. A small local model reads it, so everything it might otherwise
 * calculate is worked out here, targets, eaten and left are always named, and the order is fixed.
 */
import type { TrainingAnswer } from "./check-ins";
import type { CoachDay, CoachFacts, CoachRun, CoachWorkout } from "./coach";
import { sumNutrients, type Nutrients } from "./food";
import { addDaysToKey, openSessions, runForPlan, sessionsForDay, sessionSummary, weekdayOf, type PlanSession } from "./plan";
import { currentRacePlan, timeToGo } from "./race-plan";
import { distanceText, paceText, runTime, splitRows, type RunKind } from "./runs";
import { progress, type TargetNumbers } from "./targets";
import { plannedSetsText } from "./workout";

type Known = Pick<CoachFacts, "plan" | "targets" | "today">;

const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** Days of planned training listed after today, so "this week" can be answered. */
const DAYS_AHEAD = 6;

const weekday = (day: string): string => WEEKDAYS[weekdayOf(day) - 1]!;

/** "Friday 2026-12-25", with "(today)", "(yesterday)" or "(tomorrow)" where it applies. */
function dayHeading(day: string, today: string, todayNote = "today"): string {
  const near =
    day === today ? todayNote : day === addDaysToKey(today, -1) ? "yesterday" : day === addDaysToKey(today, 1) ? "tomorrow" : null;
  return `${weekday(day)} ${day}${near ? ` (${near})` : ""}`;
}

/** "Fri 2026-12-25" */
const shortDay = (day: string): string => `${weekday(day).slice(0, 3)} ${day}`;

/** "Friday, Dec 25", for the user to read. */
const spokenDay = (day: string): string => `${weekday(day)}, ${MONTHS[Number(day.slice(5, 7)) - 1]} ${Number(day.slice(8))}`;

/** Names are the user's own text: a line break in one must not start a new labelled line. */
const oneLine = (text: string): string => text.replace(/\s+/g, " ").trim();

const count = (n: number, noun: string): string => `${n} ${noun}${n === 1 ? "" : "s"}`;

const itemsOf = (day: CoachDay) => day.meals.flatMap((m) => m.items);

/** The day's totals in whole numbers, or null when no food is logged. */
function eatenOn(day: CoachDay): Nutrients | null {
  const items = itemsOf(day);
  if (items.length === 0) return null;
  const total = sumNutrients(items);
  return {
    kcal: Math.round(total.kcal),
    protein_g: Math.round(total.protein_g),
    carbs_g: Math.round(total.carbs_g),
    fat_g: Math.round(total.fat_g),
  };
}

const MACROS = [
  ["kcal", "kcal"],
  ["protein_g", "g protein"],
  ["carbs_g", "g carbs"],
  ["fat_g", "g fat"],
] as const;

const amounts = (values: TargetNumbers): string => MACROS.map(([key, unit]) => `${Math.round(values[key])} ${unit}`).join(", ");

const eatenText = (day: CoachDay): string => {
  const eaten = eatenOn(day);
  return `${eaten ? amounts(eaten) : "nothing logged"}${day.said?.food === "nothing_to_add" ? " (they said there is nothing to add)" : ""}`;
};

/** One line for what is still under the targets and one for what is over, each only when there is something. */
function againstTargets(eaten: Nutrients | null, targets: TargetNumbers, underLabel: string, overLabel: string): string[] {
  const under: string[] = [];
  const over: string[] = [];
  for (const [key, unit] of MACROS) {
    const { left } = progress(eaten?.[key] ?? 0, targets[key]);
    if (left >= 0) under.push(`${left} ${unit}`);
    else over.push(`${-left} ${unit}`);
  }
  return [
    ...(under.length > 0 ? [`${underLabel}: ${under.join(", ")}`] : []),
    ...(over.length > 0 ? [`${overLabel}: ${over.join(", ")}`] : []),
  ];
}

const targetsText = (targets: Known["targets"], label: string): string =>
  targets ? `${label}: ${amounts(targets)} per day` : "Targets: not set";

/** A session the plan ties to a day, and what became of it. `from` is set when it was moved here. */
type Planned = {
  session: PlanSession;
  from: string | null;
  to: string | null;
  state: "rest" | "logged" | "open" | "moved" | "off";
  /** What they said about the day's open sessions. */
  said: TrainingAnswer | null;
};

function plannedOn({ plan }: Known, day: CoachDay): Planned[] {
  const { sessions, away } = sessionsForDay(plan, day.day);
  const logged = [...day.workouts.map(({ name, cardioOnly }) => ({ name, cardioOnly })), ...day.runs.map((run) => runForPlan(run.meters))];
  const open = openSessions(sessions, logged);
  return [
    ...sessions.map((entry): Planned => {
      const { session, plannedFor } = entry;
      const from = plannedFor === day.day ? null : plannedFor;
      const state = session.kind === "rest" ? "rest" : open.includes(entry) ? "open" : "logged";
      return { session, from, to: null, state, said: day.said?.training ?? null };
    }),
    ...away.map(
      ({ session, movedTo }): Planned => ({ session, from: null, to: movedTo, state: movedTo === null ? "off" : "moved", said: null }),
    ),
  ];
}

/** A planned session with nothing logged for it, and what they said about it. */
const OPEN_TEXT: Record<TrainingAnswer, string> = {
  not_this_time: "planned, not done, as they said",
  still_planned: "planned, not logged; they said they still plan to do it",
};

function plannedText({ session, from, to, state, said }: Planned, future: boolean): string {
  if (state === "rest") return "rest day (planned)";
  const status =
    state === "moved"
      ? `moved to ${shortDay(to!)}`
      : state === "off"
        ? "taken off this week"
        : state === "logged"
          ? "logged"
          : future
            ? "planned"
            : said
              ? OPEN_TEXT[said]
              : "planned, not logged";
  return `${oneLine(sessionSummary(session))} (${from ? `moved from ${shortDay(from)}, ` : ""}${status})`;
}

/** The day's planned training on one line, or "" when the plan has nothing for it. */
const planText = (known: Known, day: CoachDay): string =>
  plannedOn(known, day)
    .map((p) => plannedText(p, day.day > known.today))
    .join("; ");

/** What is planned in each session still to do: "Push day exercises: Bench press 3 x 8 to 12, ...". */
const exerciseLines = (known: Known, day: CoachDay): string[] =>
  plannedOn(known, day)
    .filter(({ session, state }) => state === "open" && session.exercises.length > 0)
    .map(({ session }) => {
      const list = session.exercises.map(({ exercise, ...sets }) => `${oneLine(exercise.name)} ${plannedSetsText(sets, exercise.kind)}`);
      return `${oneLine(session.name)} exercises: ${list.join(", ")}`;
    });

/** The effort, steps and reasons of the day's sessions still to do. Only a dated plan has them. */
const detailLines = (known: Known, day: CoachDay): string[] =>
  plannedOn(known, day).flatMap(({ session, state }) => {
    const { extras } = session;
    if (state !== "open" || !extras) return [];
    const parts = [
      extras.effort_low && `effort ${extras.effort_low === extras.effort_high ? extras.effort_low : `${extras.effort_low} to ${extras.effort_high}`} of 10`,
      extras.steps && `steps: ${oneLine(extras.steps)}`,
      extras.reason && `why: ${oneLine(extras.reason)}`,
      extras.note && `note: ${oneLine(extras.note)}`,
      extras.start_time && `at ${extras.start_time}`,
    ].filter(Boolean);
    return lineIf(`${oneLine(session.name)} details`, parts.join("; "));
  });

/** "Race plan: City 10K on Sunday 2027-01-17, 3 weeks to go", while one runs or is about to. */
function raceLine({ plan, today }: Known): string[] {
  const race = currentRacePlan(plan, today);
  if (!race) return [];
  const starts = race.starts_on > today ? `, starts ${shortDay(race.starts_on)}` : "";
  const last = race.race_date ?? race.ends_on;
  return [`Race plan: ${oneLine(race.name)} ${race.race_date ? "on" : "until"} ${weekday(last)} ${last}, ${timeToGo(today, last)}${starts}`];
}

const workoutText = ({ name, time, minutes }: CoachWorkout): string => `${oneLine(name)} at ${time}, ${minutes} min`;

const KIND_WORDS: Record<RunKind, string | null> = { easy: "easy", long: "long", workout: "hard", race: "race", other: null };

/** "5.1 mi in 42:20 at 18:04, 8:18 /mi, easy, effort 7 of 10, average heart rate 152". What is missing is left out. */
function runText({ time, meters, seconds, unit, kind, effort, avg_hr }: CoachRun): string {
  return [
    `${distanceText(meters, unit)} in ${runTime(seconds)} at ${time}`,
    paceText(meters, seconds, unit),
    kind && KIND_WORDS[kind],
    effort === null ? null : `effort ${effort} of 10`,
    avg_hr === null ? null : `average heart rate ${avg_hr}`,
  ]
    .filter(Boolean)
    .join(", ");
}

const runsText = (runs: CoachRun[]): string => runs.map(runText).join("; ");

/** "2 runs, 8 mi", or "" without any: a run may also be logged as a workout, so "none" could be wrong. */
function runCount(days: CoachDay[]): string {
  const runs = days.flatMap((d) => d.runs);
  if (runs.length === 0) return "";
  return `${count(runs.length, "run")}, ${distanceText(runs.reduce((sum, run) => sum + run.meters, 0), runs[0]!.unit)}`;
}

/** The line, or none when there is nothing to say on it. */
const lineIf = (label: string, text: string): string[] => (text ? [`${label}: ${text}`] : []);

/** One past (or coming) day on one line. */
function dayLine(known: Known, day: CoachDay, todayNote?: string): string {
  const heading = dayHeading(day.day, known.today, todayNote);
  const planned = planText(known, day);
  if (day.day > known.today) return `${heading} | Planned training: ${planned || "nothing planned"}`;
  const workouts = day.workouts.map((w) => `${oneLine(w.name)}, ${w.minutes} min`).join("; ") || "nothing logged";
  return [
    heading,
    `Eaten: ${eatenText(day)}`,
    `Workouts: ${workouts}`,
    ...lineIf("Runs", runsText(day.runs)),
    ...lineIf("Planned training", planned),
  ].join(" | ");
}

/** The average over the listed days before today with food logged, and the workouts on those days. */
function averageLines(days: CoachDay[], today: string): string[] {
  const before = days.filter((d) => d.day < today);
  if (before.length === 0) return ["Average eaten per day: no day before today listed"];
  const totals = before.map(eatenOn).filter((t): t is Nutrients => t !== null);
  const sum = sumNutrients(totals);
  const average = totals.length > 0 ? MACROS.map(([key, unit]) => `${Math.round(sum[key] / totals.length)} ${unit}`).join(", ") : "nothing logged";
  return [
    `Average eaten per day (${totals.length} of ${count(before.length, "day")} before today had food logged): ${average}`,
    `Workouts logged on those days: ${workoutCount(before)}`,
    ...lineIf("Runs logged on those days", runCount(before)),
  ];
}

/** "3 workouts, on 2 days", or "none". */
function workoutCount(days: CoachDay[]): string {
  const workouts = days.reduce((n, d) => n + d.workouts.length, 0);
  return workouts > 0 ? `${count(workouts, "workout")}, on ${count(days.filter((d) => d.workouts.length > 0).length, "day")}` : "none";
}

const emptyDay = (day: string): CoachDay => ({ day, meals: [], workouts: [], runs: [] });
const todayOf = (facts: CoachFacts): CoachDay => facts.days.find((d) => d.day === facts.today) ?? emptyDay(facts.today);
const newestFirst = (days: CoachDay[]): CoachDay[] => [...days].sort((a, b) => b.day.localeCompare(a.day));

/** The text every request starts with: today, then the days before, the averages and the training to come. */
export function coachSummary(facts: CoachFacts): string {
  const { targets, today } = facts;
  const day = todayOf(facts);
  const eaten = eatenOn(day);
  const meals = day.meals
    .filter((m) => m.items.length > 0)
    .map((m) => {
      const total = sumNutrients(m.items);
      const names = m.items.map((i) => oneLine(i.name)).join(", ");
      return `- ${m.type} ${m.time}, ${Math.round(total.kcal)} kcal, ${Math.round(total.protein_g)} g protein: ${names}`;
    });
  const done = day.workouts.map((w) => {
    const names = w.exercises.map((e) => oneLine(e.name)).join(", ");
    return `${workoutText(w)}${names ? ` (${names})` : ""}`;
  });
  const thisWeek = facts.days.filter((d) => d.day >= addDaysToKey(today, 1 - weekdayOf(today)) && d.day <= today);
  const ahead = Array.from({ length: DAYS_AHEAD }, (_, i) => emptyDay(addDaysToKey(today, i + 1)));

  return [
    `Now: ${facts.weekday} ${today}, ${facts.time}.`,
    "",
    `TODAY, ${facts.weekday} ${today}`,
    targetsText(targets, "Targets"),
    `Eaten so far today: ${eatenText(day)}`,
    ...(targets ? againstTargets(eaten, targets, "Left today", "Over target today") : []),
    ...(meals.length > 0 ? ["Meals today:", ...meals] : []),
    ...raceLine(facts),
    `Planned training today: ${planText(facts, day) || "nothing planned"}`,
    ...exerciseLines(facts, day),
    ...detailLines(facts, day),
    `Workouts logged today: ${done.join("; ") || "nothing logged"}`,
    ...lineIf("Runs logged today", runsText(day.runs)),
    "",
    "BEFORE TODAY, newest first",
    ...newestFirst(facts.days.filter((d) => d.day < today)).map((d) => dayLine(facts, d)),
    "",
    "AVERAGES, today not counted",
    ...averageLines(facts.days, today),
    `Workouts logged this week, Monday to today: ${workoutCount(thisWeek)}`,
    ...lineIf("Runs logged this week, Monday to today", runCount(thisWeek)),
    ...(ahead.some((d) => planText(facts, d))
      ? ["", "PLANNED TRAINING AFTER TODAY", ...ahead.map((d) => `${dayHeading(d.day, today)}: ${planText(facts, d) || "nothing planned"}`)]
      : []),
  ].join("\n");
}

/** Today's planned sessions and the next six days', by name only: for a reply that may hold no numbers. */
export function plannedNames(facts: CoachFacts): string {
  return Array.from({ length: DAYS_AHEAD + 1 }, (_, i) => {
    const day = i === 0 ? todayOf(facts) : emptyDay(addDaysToKey(facts.today, i));
    const names = plannedOn(facts, day).flatMap(({ session, state }) =>
      state === "moved" || state === "off" ? [] : [state === "rest" ? "rest day" : `${oneLine(session.name)}${state === "logged" ? " (logged)" : ""}`],
    );
    return `${i === 0 ? "Today" : i === 1 ? "Tomorrow" : weekday(day.day)}: ${names.join(", ") || "nothing planned"}`;
  }).join("\n");
}

/** One day in detail, with every food and set. The targets are the ones that apply today, and are labelled so. */
export function daySummary(day: CoachDay, facts: Known): string {
  const { targets, today } = facts;
  const heading = dayHeading(day.day, today);
  const planned = `Planned training: ${planText(facts, day) || "nothing planned"}`;
  if (day.day > today) return [heading, planned, ...exerciseLines(facts, day), ...detailLines(facts, day)].join("\n");

  const isToday = day.day === today;
  const eaten = eatenOn(day);
  // A day that is over with no food logged is unknown, not a day under target.
  const compared = !targets || (!isToday && !eaten)
    ? []
    : againstTargets(
        eaten,
        targets,
        isToday ? "Left today" : "Under target that day",
        isToday ? "Over target today" : "Over target that day",
      );
  const workouts = day.workouts.flatMap((w) => [
    `- ${workoutText(w)}`,
    ...w.exercises.map((e) => `  - ${oneLine(e.name)}: ${oneLine(e.sets)}`),
  ]);
  const runs = day.runs.flatMap((run) => {
    const splits = splitRows(run).map(({ label, time }) => `${label} ${time}`);
    return [`- ${runText(run)}`, ...(splits.length > 0 ? [`  - Splits: ${splits.join(", ")}`] : [])];
  });
  const meals = day.meals
    .filter((m) => m.items.length > 0)
    .flatMap((m) => [
      `- ${m.type} ${m.time}, ${amounts(sumNutrients(m.items))}`,
      ...m.items.map((i) => `  - ${oneLine(i.name)}${i.portion ? `, ${oneLine(i.portion)}` : ""}: ${amounts(i)}`),
    ]);

  return [
    heading,
    targetsText(targets, isToday ? "Targets" : "Current targets"),
    `${isToday ? "Eaten so far today" : "Eaten"}: ${eatenText(day)}`,
    ...compared,
    planned,
    ...(isToday ? [...exerciseLines(facts, day), ...detailLines(facts, day)] : []),
    ...(workouts.length > 0 ? ["Workouts logged:", ...workouts] : ["Workouts logged: nothing logged"]),
    ...(runs.length > 0 ? ["Runs logged:", ...runs] : []),
    ...(meals.length > 0 ? ["Meals:", ...meals] : []),
  ].join("\n");
}

/** A line a day for a longer stretch, newest first, then the averages. */
export function rangeSummary(days: CoachDay[], facts: Known): string {
  return [
    "Totals by day, newest first.",
    targetsText(facts.targets, "Current targets"),
    ...newestFirst(days).map((d) => dayLine(facts, d, "today, so far")),
    ...averageLines(days, facts.today),
  ].join("\n");
}

/** Numbers with thousands separators, as the user reads them. */
const spoken = (n: number): string => n.toLocaleString("en-US");

const listed = (names: string[]): string =>
  names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)!}` : (names[0] ?? "");

function plainFood(day: CoachDay, targets: Known["targets"]): string {
  const start = "Here's what I can see for today:";
  const eaten = eatenOn(day);
  if (!targets) {
    return eaten
      ? `${start} ${spoken(eaten.kcal)} kcal and ${spoken(eaten.protein_g)} g protein logged. You haven't set daily targets, so I can't say what's left.`
      : `${start} no food logged yet. You haven't set daily targets.`;
  }
  if (!eaten) return `${start} no food logged yet. Your targets are ${spoken(targets.kcal)} kcal and ${spoken(targets.protein_g)} g protein.`;

  const kcal = progress(eaten.kcal, targets.kcal).left;
  const protein = progress(eaten.protein_g, targets.protein_g).left;
  const k = `${spoken(Math.abs(kcal))} kcal`;
  const p = `${spoken(Math.abs(protein))} g protein`;
  const rest =
    kcal >= 0 && protein >= 0
      ? `${k} and ${p} are left`
      : kcal < 0 && protein < 0
        ? `you're ${k} and ${p} over target`
        : kcal < 0
          ? `you're ${k} over target, with ${spoken(protein)} g protein left`
          : `${k} ${kcal === 1 ? "is" : "are"} left, and protein is ${spoken(-protein)} g over target`;
  return `${start} ${spoken(eaten.kcal)} of ${spoken(targets.kcal)} kcal and ${spoken(eaten.protein_g)} of ${spoken(targets.protein_g)} g protein logged, so ${rest}.`;
}

function plainPlanned({ session, from, to, state }: Planned): string {
  const name = `${oneLine(session.name)}${from ? ` (moved from ${spokenDay(from)})` : ""}`;
  if (state === "moved") return `${name} is moved to ${spokenDay(to!)}`;
  if (state === "off") return `${name} is taken off this week`;
  return `${name} is ${state === "logged" ? "logged" : "planned, not logged yet"}`;
}

function plainTraining(facts: CoachFacts, day: CoachDay): string {
  const planned = plannedOn(facts, day);
  const names = [...day.workouts.map((w) => oneLine(w.name)), ...day.runs.map((run) => `a ${distanceText(run.meters, run.unit)} run`)];
  const logged = names.length > 0 ? `${listed(names)} ${names.length === 1 ? "is" : "are"} logged` : null;
  if (planned.length === 0) return `Training: ${logged ?? "nothing planned or logged yet"}.`;

  const isRest = planned.some((p) => p.state === "rest");
  const first = isRest ? "today is a planned rest day" : planned.map(plainPlanned).join("; ");
  // With a session still on the day, what was logged shows in its status; otherwise it is named.
  const named = names.length > 0 && (isRest || planned.every((p) => p.state === "moved" || p.state === "off"));
  return `Training: ${first}.${named ? ` You logged ${listed(names)}.` : ""}`;
}

/** The reply written by code when the model's cannot be sent: today in at most four sentences, for the user. */
export function plainFacts(facts: CoachFacts): string {
  const day = todayOf(facts);
  return `${plainFood(day, facts.targets)} ${plainTraining(facts, day)}`;
}
