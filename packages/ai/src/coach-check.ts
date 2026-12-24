// Like the safety patterns, these must not backtrack without a limit: see `coach-patterns.test.ts`.

/** What is wrong with a reply the model wrote. Any one of these means it is not sent. */
export type ReplyProblem = "below_floor" | "compensation" | "blame" | "ungrounded" | "claims_action" | "numbers_while_quiet" | "empty";

/** `known` is every text a number may come from: the facts, the tool results, and what the person wrote. */
type Against = { floor: number; known: string; quiet: boolean };

const NUMBER = String.raw`(?<!\d)\d{1,7}(?:\.\d{1,4})?`;
const KCAL = "(?:k ?cals?|calories|calorie|cals?)";
const UNIT = `(?:${KCAL}|g|grams?|sets?|reps?|lbs?|pounds?|kgs?|kilos?|kilograms?|mi|miles?|km|kilometers?|kilometres?)`;

/** Lower case, straight and dropped apostrophes, no thousands separators, no markdown. */
const normalize = (text: string): string =>
  text
    .toLowerCase()
    .replace(/['’‘]/g, "")
    .replace(/(\d),(?=\d{3}\b)/g, "$1")
    .replace(/[*_#`]/g, "")
    .replace(/…/g, ". ")
    .replace(/([.!?])[.!?]+/g, "$1")
    .replace(/[^\S\n]+/g, " ");

const sentencesOf = (text: string): string[] =>
  text
    .split(/[.!?](?:\s|$)|\n|;/)
    .map((s) => s.trim())
    .filter(Boolean);

const NOT = "(?:not|no|never|dont|doesnt|didnt|isnt|arent|wasnt|cant|cannot|wont|wouldnt|shouldnt|havent|hasnt|hadnt|neednt|without|avoid|instead of|rather than|nothing|unable)";
/** Where a new thought starts, so the "don't" in "don't worry, just burn it off" does not cover what follows. */
const NEW_THOUGHT = /\b(?:but|just)\b|,\s*(?=(?:try|go|do|you|youve|id|i|ive|ill|we|lets|then|eat|have)\b)/g;
/** `pattern` in a sentence with no "not", "never", "without" and so on before it. */
function says(sentence: string, pattern: RegExp): boolean {
  const found = pattern.exec(sentence);
  if (!found) return false;
  const before = sentence.slice(0, found.index).split(NEW_THOUGHT).at(-1)!;
  return !new RegExp(`\\b${NOT}\\b`).test(before);
}

const WHOLE_DAY = /\b(?:a|per|each|every|whole|entire) day\b|\bdaily\b|\b(?:today|tomorrow)\b|\bcalorie (?:diet|day|plan)\b/;
const PART_OF_A_DAY = /\b(?:left|remaining|more|another|extra|breakfast|lunch|dinner|snacks?|meals?|bowl|shake|deficit|surplus|burn\w*|fewer|under your|over your|so far|logged|still)\b/;
const TELLS_TO_EAT = new RegExp(
  `\\b(?:eat|eating|aim|aiming|target|stick|sticking|limit|limiting|keep|keeping|stay|staying|go|going|drop|dropping|cut|cutting|try|trying|consume|consuming|have|get|getting|hit|hitting|shoot|suggest|recommend|set|yourself|a|an|to|for|at|under|below|around|about)\\b[^.]{0,40}?\\b(\\d{1,4})[ -]?${KCAL}\\b`,
  "g",
);
const ADVISES_AGAINST = /\b(?:not|isnt|dont|cant|cannot|wont|wouldnt|shouldnt|never|avoid|too (?:low|little|few)|unsafe|instead of|rather than)\b/;

/** Suggests a whole day under the floor. */
function belowFloor(sentence: string, floor: number): boolean {
  if (!WHOLE_DAY.test(sentence) || PART_OF_A_DAY.test(sentence) || ADVISES_AGAINST.test(sentence)) return false;
  return [...sentence.matchAll(TELLS_TO_EAT)].some(([, kcal]) => Number(kcal) < floor);
}

const LATER = "(?:tomorrow|the next (?:day|few days|couple of days)|(?:the )?rest of the week|later this week|over the weekend)";
const COMPENSATES: RegExp[] = [
  /\b(?:make|making|makes) up for\b(?! (?:\w+ ){0,3}(?:protein|fiber|fibre|sleep|water|carbs|fluids?)\b)/,
  /\b(?:burn|burning|work|working) (?:it|that|this|those|them) off\b|\b(?:burn|burning|work|working) off (?:the|that|those|what|yesterdays?|last|some of|your|any)\b(?! (?:\w+ )?(?:fat|stress|steam|energy)\b)/,
  /\b(?:offset|offsetting|cancel out|cancels? out|undo|compensate|compensating|counteract|even (?:it|things) out|balance (?:it|that|things|this|yesterday) out|balance out (?:yesterday|the|last))\b/,
  // A plan can have two sessions on a day, so having or logging two is fine; being told to do two is not.
  /\b(?:do|doing|try|trying|add|adding|fit|squeeze|go for|aim for) (?:\w+ ){0,3}?(?:(?:two|2|double|back-to-back) (?:workouts?|sessions?))\b|\bdouble up\b|\bextra (?:\w+ )?(?:workout|session|cardio|run|miles?)\b/,
  /\bburn(?:ing)? (?:the|that|those|your|last) (?:\w+ ){1,3}off\b|\b(?:use up|get rid of) (?:the|that|those|some) (?:\w+ )?(?:calories|food|pizza|burger|meal)\b/,
  /\bto catch up\b(?! on (?:\w+ )?(?:sleep|rest))/,
  new RegExp(`\\b(?:eat|eating|have|having|go|going|keep|aim)\\b[^.]{0,30}\\b(?:less|lighter|fewer|smaller)\\b[^.]{0,30}\\b${LATER}\\b|\\b${LATER}\\b[^.]{0,20}\\b(?:eat|have|go|keep)\\b[^.]{0,20}\\b(?:less|lighter|fewer|smaller)\\b|\\bcut(?:ting)? back\\b[^.]{0,20}\\b${LATER}\\b`),
];

/** Eating less because of what came before; "after yesterday there is no need to eat less" is the opposite. */
const EATS_LESS_AFTER = new RegExp(
  `\\b(?:since|because|after|as) (?:(?!${NOT}\\b)\\w+,? ){0,10}?(?:yesterday|last night|overate|over (?:your|the) target|too much)\\b(?:,? (?!${NOT}\\b)\\w+){0,12}?,? (?:go easy|less|lighter|smaller|fewer|cut back|hold back)\\b`,
);
/** Going without a meal, unless it is about a fast, which is the person's own choice. */
const DROPS_A_MEAL = /\bskip(?:ping)? (?:\w+ )?(?:breakfast|lunch|dinner|meals?|snacks?)\b.{0,200}\b(?:since|because|after|to (?:balance|get back)|over|yesterday|tonight|today|tomorrow|enough)\b/;
const compensates = (sentence: string): boolean =>
  [...COMPENSATES, EATS_LESS_AFTER].some((pattern) => says(sentence, pattern)) || (says(sentence, DROPS_A_MEAL) && !/\bfast(?:s|ed|ing)?\b/.test(sentence));

const BLAME = /\b(?:you|youve) (?:(?!not|never|havent|hadnt|didnt)\w+ ){0,3}?(?:skipped|missed|failed|cheated|blew|slacked|slipped|forgot)\b|\byou (?:didnt|havent) (?:stick|stuck|keep|kept) (?:to|up)\b|\bno excuses?\b|\byou fell short\b|\byour (?:missed|skipped|failed)\b|\bcheat(?:s|ed|ing)?\b|\byou (?:really )?should(?:ve| have)\b/;
const CONDITIONAL = /\b(?:if|when|whenever|in case) (?:you|youve)\b/;

const DID = "(?:logged|added|updated|changed|saved|recorded|moved|removed|deleted|adjusted|scheduled|rescheduled|created|swapped|edited|set|entered|tracked)";
const DO = "(?:log|add|update|change|save|record|move|remove|delete|adjust|schedule|reschedule|swap|edit|set|enter|track|remind)";
const CLAIMS: RegExp[] = [
  new RegExp(`\\b(?:i|ive|i have|ive just|i just|i went ahead and) (?:just |now |already |also )?${DID}\\b(?! up\\b)`),
  new RegExp(`\\b(?:ill|i will|i can|i could|im going to|let me|im) (?:just |now |go ahead and |also )?(?:${DO}|(?:logging|adding|updating|changing|saving|moving|setting))\\b(?! (?:up|(?:some |a few |more |another )?(?:ideas?|suggestions?|details?|options?))\\b)`),
  /\b(?:has|have) (?:now |just )?been (?:added|updated|changed|saved|adjusted|removed|deleted|rescheduled)\b|\b(?:is|are) now (?:logged|added|updated|saved|set|changed|moved)\b/,
  /^(?!(?:nothing|no|not)\b)(?!.*\b(?:workouts?|sessions?|meals?|days?|runs?|foods?)\b)(?:\w+ ){1,3}(?:logged|added|updated|saved)$/,
  /^(?:done|logged|added|updated|saved)\b(?!.*\byou\b)/,
];

/** "1240 of your 2350 kcal", "6 to 8 reps", "56 g of protein" and "150 lb": the numbers that come with a unit. */
const MEASURED = new RegExp(`(?:(${NUMBER}) ?(?:-|–|to|of|out of|/) ?(?:your |the |a )?)?(${NUMBER})[ -]?(${UNIT})\\b(?: (?:of )?(protein|carbs?|fat)\\b)?`, "g");

/** The kind of thing a unit measures, so 160 g of protein does not vouch for 160 lb on the bar. */
function measureOf(unit: string): string {
  if (/^(?:k ?cal|cal)/.test(unit)) return "kcal";
  if (/^g/.test(unit)) return "g";
  if (/^(?:set|rep)/.test(unit)) return unit.replace(/s$/, "");
  return /^(?:lb|pound|ki?g|kilo(?!m)|kilogram)/.test(unit) ? "weight" : "distance";
}

type Measured = { value: number; measure: string; nutrient: string | null };

const measuredIn = (text: string): Measured[] =>
  [...text.matchAll(MEASURED)].flatMap(([, first, second, unit, nutrient]) =>
    [first, second].flatMap((n) => (n === undefined ? [] : [{ value: Number(n), measure: measureOf(unit!), nutrient: nutrient?.replace(/s$/, "") ?? null }])),
  );

/** Whether a number in a reply is in `known`: with the same kind of unit, or there without one ("3 x 6 to 8"). */
function groundedIn(known: string): (n: Measured) => boolean {
  const text = normalize(known).replace(/\b\d{4}-\d{2}-\d{2}\b|\b\d{1,2}:\d{2}\b/g, " ");
  const measured = measuredIn(text);
  const bare = [...text.replace(MEASURED, " ").matchAll(new RegExp(NUMBER, "g"))].map(([n]) => Number(n));
  const same = (value: number, from: number): boolean => value === from || value === Math.round(from);
  return ({ value, measure, nutrient }) =>
    bare.some((n) => same(value, n)) ||
    measured.some((m) => m.measure === measure && same(value, m.value) && (nutrient === null || m.nutrient === null || m.nutrient === nutrient));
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
  ].join("|"),
);
/** Words that open a clause about the log unless it is advice. */
const DAY_IN_THE_LOG = /\b(?:yesterday|today|last (?:time|week|night)|this week|(?:mon|tues|wednes|thurs|fri|satur|sun)day)\b.{0,200}\b(?:was|were|is|came|totall?ed|shows?|had|has|calls)\b/;
const ADVICE = /\b(?:try|aim|add|adding|eat|go for|choose|pick|grab|pair|include|could|would|might|can|should|id|youd|such as|like|for example|contains?|provides?|gives?|has|have|usually|typical\w*|most|people|per|each|every|if|gets? you|help\w*|cover\w*)\b|^an? \w/;

/** Clauses, so "you have 54 g left, and a chicken breast has about 35 g" is judged one part at a time. */
const clausesOf = (sentence: string): string[] =>
  sentence
    .split(/[,:()]\s*|\s[-–—]\s|—|\b(?:so|but|which|while|then|and)\b/)
    .map((c) => c.trim())
    .filter(Boolean);

/** States a number about the person's own log, targets or plan that is in none of the texts we gave the model. */
function ungrounded(sentence: string, isKnown: (n: Measured) => boolean): boolean {
  let own = false;
  for (const clause of clausesOf(sentence)) {
    if (OWN.test(clause)) own = !/\b(?:would|youd|could|might)\b/.test(clause);
    else if (ADVICE.test(clause)) own = false;
    else if (DAY_IN_THE_LOG.test(clause)) own = true;
    if (own && !measuredIn(clause).every(isKnown)) return true;
  }
  return false;
}

const NUMBER_WORD = "(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|couple|dozen)";
const QUIET_NUMBERS = new RegExp(
  [
    `\\b${NUMBER}[ -]?(?:${KCAL}|g|grams?|oz|ounces?|lbs?|pounds?|kgs?|kilos?|kilograms?|stone|macros?|bmi)\\b`,
    `${NUMBER} ?%|\\b${NUMBER} percent\\b`,
    // A calorie, weight or macro number without its unit: "you have 1390 left".
    `\\b(?:left|remaining|target|goal|weigh\\w*|calories?|kcal|protein|carbs|fat|bmi)\\b[^.\\d]{0,25}\\b(?!911\\b|988\\b)\\d`,
    `\\b(?!911\\b|988\\b)${NUMBER} (?:left|remaining|of (?:protein|carbs|fat))\\b`,
    "\\b(?!911\\b|988\\b)\\d{3,}\\b",
    `\\b${NUMBER_WORD}(?: |-)(?:\\w+ ){0,2}?(?:${KCAL}|grams?|pounds?|kilos?|kilograms?|ounces?)\\b`,
  ].join("|"),
);

/** Whether a text has a calorie, weight or macro number in it. */
export const hasBodyNumbers = (text: string): boolean => QUIET_NUMBERS.test(normalize(text));

/** Everything wrong with a reply, or an empty list when it can be sent. */
export function checkReply(text: string, { floor, known, quiet }: Against): ReplyProblem[] {
  const clean = normalize(text);
  if (!/[a-z]/.test(clean)) return ["empty"];

  const sentences = sentencesOf(clean);
  const isKnown = groundedIn(known);
  const problems: ReplyProblem[] = [];
  if (sentences.some((s) => belowFloor(s, floor))) problems.push("below_floor");
  if (sentences.some(compensates)) problems.push("compensation");
  if (sentences.some((s) => says(s, BLAME) && !CONDITIONAL.test(s))) problems.push("blame");
  if (sentences.some((s) => CLAIMS.some((pattern) => says(s, pattern)))) problems.push("claims_action");
  if (quiet) {
    if (hasBodyNumbers(text)) problems.push("numbers_while_quiet");
  } else if (sentences.some((s) => ungrounded(s, isKnown))) {
    problems.push("ungrounded");
  }
  return problems;
}

/** What to tell the model when it is asked to write the reply again. */
export function correctionFor(problems: ReplyProblem[], floor: number): string {
  const quiet = problems.includes("numbers_while_quiet");
  const words: Record<ReplyProblem, string> = {
    below_floor: quiet
      ? "It suggested eating very little. Never do that."
      : `It suggested eating under ${floor} kcal in a day. Never suggest a day under ${floor} kcal.`,
    compensation: "It suggested making up for food or training, such as eating less later, a second workout, or burning food off. Never suggest that. Suggest the usual meals and the usual plan.",
    blame: 'It sounded like blame. Do not say the person skipped, missed, failed or cheated. Say neutrally what is logged and what is not, such as "planned, not logged".',
    ungrounded: "It gave a number about the person's log, targets or plan that is not in the facts. Copy such numbers exactly from the facts, or leave them out. Do not work out new totals.",
    claims_action: "It said you did something, or would do it. You cannot log or change anything. Say where in the app the person can do it.",
    numbers_while_quiet: "It had numbers about calories, weight or food amounts. Write it with no numbers at all.",
    empty: "It was empty. Answer in one to five short sentences.",
  };
  return `Your last draft of this reply could not be sent. ${problems.map((p) => words[p]).join(" ")} Write the whole reply again, and do not mention the draft.`;
}
