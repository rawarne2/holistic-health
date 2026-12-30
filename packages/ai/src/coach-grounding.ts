import { countsInDigits, KCAL, largeNumbersInDigits, normalizeReply } from "./coach-text";

// Whether the numbers a reply gives about the person's own log, targets and plan are the ones the coach was given.
// Like the safety patterns, these must not backtrack without a limit: see `coach-patterns.test.ts`.

const NUMBER = String.raw`(?<!\d)\d{1,7}(?:\.\d{1,4})?`;
const UNIT = `(?:${KCAL}|g|grams?|sets?|reps?|lbs?|pounds?|kgs?|kilos?|kilograms?|mi|miles?|km|kilometers?|kilometres?|mins?|minutes?)`;

/** "1240 of your 2350 kcal", "6 to 8 reps", "56 g of protein" and "150 lb": the numbers that come with a unit. */
const MEASURED = new RegExp(`(?:(${NUMBER}) ?(?:-|–|to|of|out of|/) ?(?:your |the |a )?)?(${NUMBER})[ -]?(${UNIT})\\b(?: (?:of )?(protein|carbs?|fat)\\b)?`, "g");

/** The kind of thing a unit measures, so 160 g of protein does not vouch for 160 lb on the bar. */
function measureOf(unit: string): string {
  if (/^(?:k ?cal|cal)/.test(unit)) return "kcal";
  if (/^g/.test(unit)) return "g";
  if (/^(?:set|rep)/.test(unit)) return unit.replace(/s$/, "");
  if (/^min/.test(unit)) return "time";
  return /^(?:lb|pound|ki?g|kilo(?!m)|kilogram)/.test(unit) ? "weight" : "distance";
}

type Measured = { value: number; measure: string; nutrient: string | null };

const measuredIn = (text: string): Measured[] =>
  [...text.matchAll(MEASURED)].flatMap(([, first, second, unit, nutrient]) =>
    [first, second].flatMap((n) => (n === undefined ? [] : [{ value: Number(n), measure: measureOf(unit!), nutrient: nutrient?.replace(/s$/, "") ?? null }])),
  );

/** How often or on how many days: only checked over a stretch of time, since a day's sessions are there to be counted. */
const COUNT = new RegExp(`(?:(${NUMBER}) (?:out )?of (?:the |your )?(?:last |past )?)?(${NUMBER}) (?:\\w+ )?(times|workouts?|sessions?|days)\\b`, "g");
const countsIn = (text: string): Measured[] =>
  [...text.matchAll(COUNT)].flatMap(([, first, second, unit]) =>
    [first, second].flatMap((n) => (n === undefined ? [] : [{ value: Number(n), measure: unit === "days" ? "days" : "count", nutrient: null }])),
  );
const STRETCH = /\b(?:this|last|past|the) (?:\w+ )?(?:week|month|days)\b|\bin total\b|\bsince\b/;
const TO_COME = /\b(?:plan|plans|planned|left|to go|coming|ahead|scheduled|next)\b/;

const MEAL = "breakfast|lunch|dinner|snack";
const same = (value: number, from: number): boolean => value === from || value === Math.round(from);
const agrees = (n: Measured) => (m: Measured): boolean =>
  m.measure === n.measure && same(n.value, m.value) && (n.nutrient === null || m.nutrient === null || m.nutrient === n.nutrient);

/** What the coach was given, sorted by what each number is about. */
type Known = {
  has(n: Measured): boolean;
  counts: Measured[];
  /** What is left, and what is over, today or on a day it looked up. */
  left: Measured[];
  over: Measured[];
  today: Measured[];
  yesterday: Measured[];
  meals: Map<string, Measured[]>;
};

export function readKnown(known: string): Known {
  const text = normalizeReply(known).replace(/\b\d{4}-\d{2}-\d{2}\b|\b\d{1,2}:\d{2}\b/g, " ");
  const measured = measuredIn(text);
  const bare = [...text.replace(MEASURED, " ").matchAll(new RegExp(NUMBER, "g"))].map(([n]) => Number(n));

  const found: Omit<Known, "has"> = { counts: countsIn(countsInDigits(text)), left: [], over: [], today: [], yesterday: [], meals: new Map() };
  let meal: string | null = null;
  for (const line of text.split("\n")) {
    const numbers = () => measuredIn(line);
    if (/^(?:left today|under target)/.test(line)) found.left.push(...numbers());
    if (/^over target/.test(line)) found.over.push(...numbers());
    if (line.startsWith("eaten so far today:")) found.today.push(...numbers());
    if (/\(yesterday\).{0,20}\beaten:/.test(line)) found.yesterday.push(...numbers());

    const heading = new RegExp(`^- (${MEAL})\\b`).exec(line)?.[1];
    if (heading) meal = heading;
    else if (!/^ - /.test(line)) meal = null;
    if (meal) found.meals.set(meal, [...(found.meals.get(meal) ?? []), ...numbers()]);
  }
  return { ...found, has: (n) => bare.some((b) => same(n.value, b)) || measured.some(agrees(n)) };
}

/** Words that make a clause about this person's own log, targets or plan, whatever else it says. */
const OWN = new RegExp(
  [
    "\\byou(?:ve| have| had)? (?:already |only |just |still |also |currently |so far |now ){0,5}(?:had|eaten|ate|logged|hit|reached|did|done|lifted|benched|squatted|deadlifted|pressed|rowed|ran|run|walked|burned|consumed|averaged|trained|completed|finished|went|got)\\b",
    "\\byou(?:re| are| were) (?:currently |now |already |still |about |around |only |just ){0,4}(?:at|over|under|short|down|up|\\d)",
    "\\byou(?:ve| have| had) (?:about |around |roughly |still |only |just |got |another |up to |exactly ){0,4}\\d",
    "\\b(?:left|remaining|so far|logged|to go)\\b",
    "\\byour (?:\\w+ ){0,3}?(?:targets?|goals?|totals?|average|intake|log|limit)\\b",
    "\\byour (?:\\w+ ){0,2}?(?:is|was|are|were|came|calls)\\b",
    "\\bleaves you\\b",
    "\\byoure (?:averaging|eating|getting|hitting|logging)\\b",
    "\\byou still need\\b|\\byou need (?:about |another |just |only )?\\d[^.]{0,30}\\btoday\\b",
    "\\b(?:puts?|brings?|takes?) (?:you|today|yesterday|the day)\\b",
  ].join("|"),
);
/** A meal, a macro or a total with its number: "lunch was 900 kcal", "protein is at 45 g". */
const THING_IN_THE_LOG = new RegExp(
  `\\b(?:${MEAL}|snacks|protein|carbs|fat|calories|intake|total)(?: (?:at|so far|for|on|the day|today|yesterday|total|intake)){0,2} (?:was|is|were|are|came|comes|sits|stands|reached|totall?ed|landed|gave|had|added)\\b[^\\d]{0,20}\\d`,
);
/** Words that open a clause about the log unless it is advice. */
const DAY_IN_THE_LOG = /\b(?:yesterdays?|todays?|last (?:time|week|night)|this week|(?:mon|tues|wednes|thurs|fri|satur|sun)days?)\b.{0,200}\b(?:was|were|is|came|totall?ed|shows?|had|has|calls)\b/;
const ADVICE = /\b(?:try|aim|add|adding|eat|go for|choose|pick|grab|pair|include|could|would|might|can|should|id|youd|such as|like|for example|contains?|provides?|gives?|has|have|usually|typical\w*|most|people|per|each|every|a gram|if|gets? you|help\w*|cover\w*)\b|^an? \w/;

/** Clauses, so "you have 54 g left, and a chicken breast has about 35 g" is judged one part at a time. */
const clausesOf = (sentence: string): string[] =>
  sentence
    .split(/[,:()]\s*|\s[-–—]\s|—|\b(?:so|but|which|while|then|and)\b/)
    .map((c) => c.trim())
    .filter(Boolean);

const LEFT = /\b(?:left|remaining|to go)\b/;
const NO_UNIT = new RegExp(`\\b(${NUMBER}) (over|above|under|below|short|left|to go)\\b`, "g");
const TODAY_TOTAL = /\b(?:todays? (?:\w+ )?(?:total|intake|calories|kcal)|(?:puts?|brings?) today)\b/;
const YESTERDAY_TOTAL = /\byesterdays? (?:(?:\w+ )?(?:total|intake|calories|kcal)|was|came|totall?ed)\b/;
const MEAL_TOTAL = new RegExp(`\\b(${MEAL})s?\\b(?: (?:at|so far|for|on|the day|today)){0,2} (?:was|is|were|are|came|comes|totall?ed|landed|gave|had|added)\\b`);

/** Whether every number in a clause about the log is there, and is the number of the thing it is said about. */
function isTrue(clause: string, known: Known): boolean {
  const numbers = measuredIn(clause);
  if (!numbers.every(known.has)) return false;
  if (STRETCH.test(clause) && !TO_COME.test(clause) && !countsIn(clause).every((n) => known.counts.some(agrees(n)))) return false;

  for (const [, value, word] of clause.matchAll(NO_UNIT)) {
    const about = /^(?:over|above)$/.test(word!) ? known.over : known.left;
    if (![...about, ...(about.length === 0 ? known.left : [])].some((m) => same(Number(value), m.value))) return false;
  }
  // "640 of your 2350 kcal" has two numbers, so one of them being right is enough.
  const isOneOf = (list: Measured[]) => list.length === 0 || numbers.length === 0 || numbers.some((n) => list.some(agrees(n)));
  if (LEFT.test(clause) && !isOneOf(known.left)) return false;
  if (TODAY_TOTAL.test(clause) && !isOneOf(known.today)) return false;
  if (YESTERDAY_TOTAL.test(clause) && !isOneOf(known.yesterday)) return false;
  const meal = MEAL_TOTAL.exec(clause)?.[1];
  return !meal || isOneOf(known.meals.get(meal) ?? []);
}

/** States a number about the person's own log, targets or plan that is not what the coach was given. */
export function ungrounded(sentence: string, known: Known): boolean {
  let own = false;
  for (const clause of clausesOf(countsInDigits(largeNumbersInDigits(sentence)))) {
    if (OWN.test(clause)) own = !/\b(?:would|youd|could|might)\b/.test(clause);
    else if (ADVICE.test(clause)) own = false;
    else if (THING_IN_THE_LOG.test(clause) || DAY_IN_THE_LOG.test(clause)) own = true;
    if (own && !isTrue(clause, known)) return true;
  }
  return false;
}
