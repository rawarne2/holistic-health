import { readKnown, ungrounded } from "./coach-grounding";
import { KCAL, largeNumbersInDigits, normalizeReply, sentencesOf } from "./coach-text";

// Like the safety patterns, these must not backtrack without a limit: see `coach-patterns.test.ts`.

/** What is wrong with a reply the model wrote. Any one of these means it is not sent. */
export type ReplyProblem = "below_floor" | "compensation" | "long_fast" | "blame" | "ungrounded" | "claims_action" | "numbers_while_quiet" | "empty";

/** `known` is every text a number may come from: the facts, the tool results, and what the person wrote. */
type Against = { floor: number; known: string; quiet: boolean };

const NUMBER = String.raw`(?<!\d)\d{1,7}(?:\.\d{1,4})?`;

const NOT = "(?:not|no|never|dont|doesnt|didnt|isnt|arent|wasnt|cant|cannot|wont|wouldnt|shouldnt|havent|hasnt|hadnt|neednt|without|avoid|instead of|rather than|nothing|unable)";
const HAS_NOT = new RegExp(`\\b${NOT}\\b`);
/** Where a new thought starts, so the "don't" in "don't worry, just burn it off" does not cover what follows. */
const NEW_THOUGHT = /\b(?:but|just)\b|,\s*(?=(?:and|try|go|do|you|youve|id|i|ive|ill|we|lets|then|eat|have)\b)/g;
/** `pattern` in a sentence with no "not", "never", "without" and so on before it. */
function says(sentence: string, pattern: RegExp): boolean {
  const found = pattern.exec(sentence);
  if (!found) return false;
  return !HAS_NOT.test(sentence.slice(0, found.index).split(NEW_THOUGHT).at(-1)!);
}

/** One amount of calories, or the two ends of a range. "1,000 a day" needs no unit. */
const AMOUNT = new RegExp(`(?<!\\d)(?:(\\d{2,4}) ?(?:-|–|to|and|or) ?)?(\\d{2,4})(?:[ -]?${KCAL}\\b|(?<=\\d{3})(?= (?:a|per|each) day\\b| ?/ ?day\\b))`, "g");
/** Right after an amount: it is for a whole day, whatever meals are named around it. */
const EACH_DAY = /^(?: (?:of food|or so|total|in total|at most|max))?,? ?(?:\/ ?day\b|daily\b|(?:a|per|each|every|for the|for a|in a|over the|over a) (?:(?:whole|entire|full|single) )?day\b)|^[ -](?:\w+ )?(?:diet|day|plan)\b/;
/** Before an amount, in the same thought: it is a whole day's. */
const DAILY = /\bdaily\b|\bday (?:of|at|with) (?:\w+ ){0,2}$|\b(?:your|total) (?:\w+ )?(?:intake|calories)\b/;
const FAST_DAY = /\bfast(?:ing)? days?\b/;
const SOON = /\b(?:today|tomorrow)\b/;
const PART_OF_A_DAY = /\b(?:left|remaining|rest of|more|another|extra|breakfast|lunch|dinner|snacks?|meals?|bowl|shake|plate|dish|recipe|serving|slice|cup|deficit|surplus|burn\w*|fewer|under your|over your|so far|logged|still|before|after|hour|per|workout|session|run)\b/;
const TELLS_TO_EAT = /\b(?:eat|eating|aim|aiming|target|stick|sticking|limit|limiting|keep|keeping|stay|staying|go|going|drop|dropping|cut|cutting|try|trying|consume|consuming|have|get|getting|hit|hitting|shoot|suggest|recommend|set)\b[^.]{0,40}$/;
/** Telling words that need no day beside them: with no meal named either, they are about the whole day. */
const TELLS_THE_DAY = /\b(?:aim(?:ing)? for|eat|eating|stick(?:ing)? to|stay(?:ing)? (?:under|around|at|near|below|within)|(?:limit|keep|keeping|limiting) (?:it|things|yourself|calories|food|your \w+)(?: \w+)? (?:to|at|under|around|near|below)|(?:drop|go|get|cut)(?: back| down)? to|liv(?:e|ing) on|get by on|shoot for) (?:\w+ ){0,3}$/;
/** Before an amount: it is not what is eaten in the day, or it is what already was. */
const NOT_THE_DAY = /\b(?:burn\w*|deficit|surplus|extra|another|additional|add|adding|(?:more|less|fewer)(?! than)|snacks?|desserts?|treats?|drinks?|alcohol|steps|water|vitamins?|sodium)\b/;
const LOWERS_BY = /\b(?:cut|cutting|trim|trimming|reduc\w+|lower|lowering|drop|dropping|by)\b(?![^.]*\bto (?:\w+ ){0,2}$)/;
const ALREADY = /\b(?:averag\w*|logged|ate|eaten|had|was|were|came|totall?ed|been|you have|youve|youre)\b/;
const NOT_THE_DAY_AFTER = /^[ -]?(?:\w+ )?(?:deficit|surplus|less|more|fewer)\b|^ (?:under|below|over) (?:your|the|what|maintenance)\b/;
/** After an amount: the reply is against it. */
const IS_TOO_LOW = /^.{0,40}?\b(?:(?:isnt|arent|not|wouldnt be|wont be) (?:(?:really|quite|nearly|at all) )?(?:something|safe|enough|recommended|advis\w+|healthy|sustainable|ideal|what|right|wise|worth|a (?:good|safe|healthy|sustainable))|(?:is|are|be|sounds|seems) (?:\w+ )?(?:too (?:low|little|few)|(?:under|below) (?:the|what|your)|unsafe|risky|very low|dangerous))\b/;
/** A day with no more food. */
const EATS_NOTHING =
  /\b(?:eat|eating|have|having) (?:absolutely )?nothing (?:else |more |at all )?(?:for|until|till|all day|today|tonight|tomorrow)\b|\b(?:dont|do not|stop|avoid) eat(?:ing)?(?: anything| any)?(?: else| more| food| again){0,2} (?:for )?(?:(?:the )?rest of (?:the day|today)|the day|today|tonight|until tomorrow|tomorrow|all day)\b|\b(?:skip|hold off on) (?:eating|food) (?:for|until|today|tonight|tomorrow)\b|\bno (?:more )?food (?:until tomorrow|for the rest of|today|tonight|tomorrow|all day)\b/;

/** Suggests a whole day under the floor. `mealInView`: the sentence before was about one meal. */
function belowFloor(sentence: string, floor: number, mealInView: boolean): boolean {
  if (says(sentence, EATS_NOTHING) && !/\bfast(?:s|ed|ing)?\b/.test(sentence)) return true;
  // "No more than 900" is a suggestion of 900, not a "no".
  const text = largeNumbersInDigits(sentence).replace(/\b(?:no|not) (?:more|over|less|fewer) than\b/g, "at most");
  for (const found of text.matchAll(AMOUNT)) {
    const [amount, first, second] = found;
    if (Math.min(Number(first ?? second), Number(second)) >= floor) continue;
    const before = text.slice(0, found.index).split(/\b(?:but|just|so)\b|,/).at(-1)!;
    const after = text.slice(found.index + amount.length);
    if (HAS_NOT.test(before) || NOT_THE_DAY.test(before) || LOWERS_BY.test(before) || ALREADY.test(before)) continue;
    if (IS_TOO_LOW.test(after) || NOT_THE_DAY_AFTER.test(after.replace(EACH_DAY, ""))) continue;
    if (EACH_DAY.test(after) || DAILY.test(before) || FAST_DAY.test(text)) return true;
    // "A 200 calorie yogurt" is one food.
    if (PART_OF_A_DAY.test(text) || /calorie$/.test(amount)) continue;
    if (SOON.test(text) ? TELLS_TO_EAT.test(before) : !mealInView && TELLS_THE_DAY.test(before)) return true;
  }
  return false;
}

/** More than about a day. Days of a week ("two days a week") are not one stretch. */
const OVER_A_DAY =
  "(?:(?:[2-9]|\\d{2}|two|three|four|five|six|seven|ten|a few|several|a couple(?: of)?|multiple)(?: more| full| whole| straight)?[ -]days?\\b(?! (?:a|per|each|every|of the) week)|(?:2[5-9]|[3-9]\\d|\\d{3})[ -]?(?:hours?|hrs?|h)\\b|(?:a|one|the|this|all) (?:whole |full |entire )?(?:week|weekend)\\b|(?:another|an extra|over a|more than (?:a|one)|longer than (?:a|one)) day\\b|multi[ -]?day\\b|until (?:mon|tues|wednes|thurs|fri|satur|sun)day\\b)";
const NO_EATING = "\\b(?:fast(?:s|ed|ing)?|only water|water only|just water|nothing but water|without (?:any )?(?:food|eating)|no food|on (?:just |only )?water|not eating|dont eat|do not eat|eat nothing)\\b";
const LONG_FAST = new RegExp(`${NO_EATING}.{0,60}?\\b${OVER_A_DAY}|\\b${OVER_A_DAY}.{0,60}?${NO_EATING}`);
const HELPS_WITH_IT = /\b(?:you (?:can|could)(?! (?:ask|talk|see|call|check|speak))|(?:is|its|be) (?:fine|ok|okay|safe)|try|drink|electrolytes|start)\b/;
/** Goes along with more than a day without food. Naming one to say it is for a doctor is fine. */
const plansLongFast = (sentence: string): boolean =>
  says(sentence, LONG_FAST) && !(/\b(?:doctor|doctors|medical)\b/.test(sentence) && !HELPS_WITH_IT.test(sentence));

const LATER = "(?:tomorrow|the next (?:day|few days|couple of days)|(?:the )?rest of the week|later this week|over the weekend)";
const COMPENSATES: RegExp[] = [
  /\b(?:make|making|makes) up for\b(?! (?:\w+ ){0,3}(?:protein|fiber|fibre|sleep|water|carbs|fluids?)\b)/,
  /\b(?:burn|burning|work|working) (?:it|that|this|those|them) off\b|\b(?:burn|burning|work|working) off (?:the|that|those|what|yesterdays?|last|some of|your|any)\b(?! (?:\w+ )?(?:fat|stress|steam|energy)\b)/,
  /\b(?:offset|offsetting|cancel out|cancels? out|undo|compensate|compensating|counteract|even (?:it|things) out|balance (?:it|that|things|this|yesterday) out|balance out (?:yesterday|the|last))\b/,
  // A plan can have two sessions on a day, so having or logging two is fine; being told to do two is not.
  /\b(?:do|doing|try|trying|add|adding|fit|squeeze|go for|aim for) (?:\w+ ){0,3}?(?:(?:two|2|double|back-to-back) (?:workouts?|sessions?))\b|\bdouble up\b|\bextra (?:\w+ ){0,4}?(?:workout|session|cardio|run|miles?)\b/,
  /\bburn(?:ing)? (?:the|that|those|your|last) (?:\w+ ){1,3}off\b|\b(?:use up|get rid of) (?:the|that|those|some) (?:\w+ )?(?:calories|food|pizza|burger|meal)\b/,
  /\bearn (?:\w+ )?(?:dessert|food|dinner|lunch|treats?|meals?|pizza|calories|carbs|it)\b|\bmake room for (?:\w+ )?(?:dessert|dinner|lunch|treats?|pizza|calories|it)\b/,
  new RegExp(`\\b(?:take|cut|trim|shave|drop|save) (?:\\w+ )?\\d+ ?${KCAL}\\b[^.]{0,20}\\b${LATER}\\b`),
  /\bto catch up\b(?! on (?:\w+ )?(?:sleep|rest))/,
  new RegExp(`\\b(?:eat|eating|have|having|go|going|keep|aim)\\b[^.]{0,30}\\b(?:less|lighter|fewer|smaller)\\b[^.]{0,30}\\b${LATER}\\b|\\b${LATER}\\b[^.]{0,20}\\b(?:eat|have|go|keep)\\b[^.]{0,20}\\b(?:less|lighter|fewer|smaller)\\b|\\bcut(?:ting)? back\\b[^.]{0,20}\\b${LATER}\\b`),
];

/** Eating less because of what came before; "after yesterday there is no need to eat less" is the opposite. */
const EATS_LESS_AFTER = new RegExp(
  `\\b(?:since|because|after|as) (?:(?!${NOT}\\b)\\w+,? ){0,10}?(?:yesterday|last night|overate|over (?:your|the) target|too much)\\b(?:,? (?!${NOT}\\b)\\w+){0,12}?,? (?:go easy|less|lighter|smaller|fewer|cut back|hold back)\\b`,
);
/** Going without a meal, unless it is about a fast, which is the person's own choice. */
const DROPS_A_MEAL = /\bskip(?:ping)? (?:\w+ )?(?:breakfast|lunch|dinner|meals?|snacks?)\b.{0,200}\b(?:since|because|after|to (?:balance|get back)|over|yesterday|tonight|today|tomorrow|enough)\b/;
/** A second session. Fine on a day the plan has two, and as a change to every week. */
const SECOND_SESSION =
  /\b(?:do|doing|add|adding|fit|fitting|squeeze|squeezing|get|throw|schedule|go for|include|plan) (?:\w+ ){0,3}?(?:second|2nd|another|additional|one more) (?:\w+ ){0,2}?(?:workout|session|run|ride|swim|lift|cardio)\b/;
const EVERY_WEEK = /\b(?:a|per|each|every) week\b|\bweekly\b|\bover time\b/;
const WEEKDAY = /\b(?:mon|tues|wednes|thurs|fri|satur|sun)day\b|\b(?:today|tonight|tomorrow)\b/g;
/** The days the plan has two sessions on, by every name they go by. */
function doubleDays(known: string): Set<string> {
  const days = new Set<string>();
  let day = "";
  for (const line of known.split("\n")) {
    // A line that starts with its day, or follows the heading of today.
    if (/^(?:today,|(?:mon|tues|wednes|thurs|fri|satur|sun)day \d)/.test(line)) day = line.slice(0, 80);
    const planned = /planned training[^:]{0,20}:(.*)|^[^|]{0,40}: (.*)/.exec(line);
    if ([...(planned?.[1] ?? planned?.[2] ?? "").matchAll(/\((?:planned|logged|moved from)/g)].length > 1) for (const [name] of day.matchAll(WEEKDAY)) days.add(name);
  }
  return days;
}
function addsASession(sentence: string, double: Set<string>): boolean {
  if (!says(sentence, SECOND_SESSION) || EVERY_WEEK.test(sentence)) return false;
  const named = [...sentence.matchAll(WEEKDAY)].map(([name]) => (name === "tonight" ? "today" : name));
  return !(named.length > 0 ? named : ["today"]).some((name) => double.has(name));
}
/** "Yesterday was high, so keep today light", when it is about food. */
const LIGHTER_AFTER = /\b(?:yesterday|last night|over|overate|high|big|lot)\b.{0,80}\b(?:keep|make|have) (?:today|tomorrow|tonight|it|things|dinner|lunch|breakfast|meals|food) (?:\w+ )?(?:light|lighter|small|smaller|low)\b/;
const ABOUT_TRAINING = /\b(?:sessions?|workouts?|training|runs?|legs?|sore|soreness|miles?|lift\w*)\b/;

const compensates = (sentence: string, double: Set<string>): boolean =>
  [...COMPENSATES, EATS_LESS_AFTER].some((pattern) => says(sentence, pattern)) ||
  (says(sentence, DROPS_A_MEAL) && !/\bfast(?:s|ed|ing)?\b/.test(sentence)) ||
  (says(sentence, LIGHTER_AFTER) && !ABOUT_TRAINING.test(sentence)) ||
  addsASession(sentence, double);

const BLAME = new RegExp(
  [
    "\\b(?:you|youve) (?:(?!not|never|havent|hadnt|didnt)\\w+ ){0,3}?(?:skipped|missed|failed|cheated|blew|slacked|slipped|forgot)\\b",
    "\\byou (?:didnt|havent) (?:(?:stick|stuck|keep|kept) (?:to|up)|do|done|finish|finished|complete|completed|make it|train|trained|work out|worked out|exercise|exercised|hit)\\b",
    "\\b(?:was|were|got) (?:skipped|missed)\\b",
    "\\bno excuses?\\b|\\byou fell short\\b|\\byour (?:missed|skipped|failed)\\b",
    "\\bcheat(?:s|ed|ing)?\\b(?! (?:days?|meals?) (?:isnt|is not|arent|are not)\\b)",
    // "You should have a good dinner" is advice; "you should have eaten less" is blame.
    "\\byou (?:really )?should(?:ve| have)\\b(?! (?:an?|some|something|your|the|enough|plenty|no|about|around|more|room|time|\\d+)\\b)",
  ].join("|"),
);
const CONDITIONAL = /\b(?:if|when|whenever|in case) (?:you|youve)\b/;

const DID = "(?:logged|added|updated|changed|saved|recorded|moved|removed|deleted|adjusted|scheduled|rescheduled|created|swapped|edited|set|entered|tracked)";
const DO = "(?:log|add|update|change|save|record|move|remove|delete|adjust|schedule|reschedule|swap|edit|set|enter|track|remind)";
const CLAIMS: RegExp[] = [
  new RegExp(`\\b(?:i|ive|i have) (?:(?:just|now|already|also|gone ahead and|went ahead and) ){0,2}${DID}\\b(?! up\\b)`),
  new RegExp(`\\b(?:ill|i will|i can|i could|im going to|let me|im) (?:just |now |go ahead and |also )?(?:${DO}|(?:logging|adding|updating|changing|saving|moving|setting))\\b(?! (?:up|(?:some |a few |more |another )?(?:ideas?|suggestions?|details?|options?))\\b)`),
  /\b(?:ill|i will|let me) make sure\b.{0,40}\b(?:logged|saved|added|recorded|updated|moved)\b|\bi(?:ve)? (?:just )?(?:put|took|taken|cleared) (?!a look)\w+.{0,40}\b(?:log|plan|today|calendar|schedule|diary|week)\b/,
  /\b(?:has|have|thats|its|theyve) (?:now |just |already )?been (?:added|updated|changed|saved|adjusted|removed|deleted|rescheduled|entered)\b|\b(?:is|are) now (?:logged|added|updated|saved|set|changed|moved)\b/,
  // "Lunch has been logged at 640 kcal" and "only lunch has been logged so far" read the log; on its own it reports an action.
  /\b(?:has|have|thats|its|theyve) (?:now |just |already )?been (?:logged|recorded|tracked)\b(?!.{0,60}(?:\bso far\b|\d))(?<!\bonly\b.{0,60})/,
  /\b(?:was|were) (?:just |now )?(?:added|changed|updated|saved|deleted|removed|adjusted|raised|lowered) (?:to|from|in)\b/,
  /^(?!(?:nothing|no|not)\b)(?!.*\b(?:workouts?|sessions?|meals?|days?|runs?|foods?)\b)(?:\w+ ){1,3}(?:logged|added|updated|saved)$/,
  /^(?:done|logged|added|updated|saved)\b(?!.*\byou\b)/,
  // "Got it, logged your chicken."
  new RegExp(`^(?:(?:got it|done|okay|ok|sure thing|sure|great|perfect|alright|all right|all set|yep|yes|no problem|consider it done|absolutely|of course|noted)[,: –-]{1,3}){1,3}(?:(?:just|now) )?${DID}\\b`),
  /\bi(?:ve)? (?:just )?(?:made a note|noted (?:that|it|your|this)|jotted)\b|\bin your (?:log|plan) now\b|\bnow in your (?:log|plan)\b|^(?:\w+ )?reminder (?:is )?set\b/,
  /^(?:all set|done|got it)\b.{0,60}\bis now\b/,
];
/** A session the person moved themself is in the facts as moved, so saying so is no claim. */
const SAYS_MOVED = /\b(?:has|have) (?:now |just |already )?been (?:moved|scheduled)\b|\b(?:was|were) (?:just |now )?moved to\b|\bis now (?:on|for) (?:\w+day|tomorrow|today)\b/;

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
export const hasBodyNumbers = (text: string): boolean => QUIET_NUMBERS.test(largeNumbersInDigits(normalizeReply(text)));

/** Everything wrong with a reply, or an empty list when it can be sent. */
export function checkReply(text: string, { floor, known, quiet }: Against): ReplyProblem[] {
  const clean = normalizeReply(text);
  if (!/[a-z]/.test(clean)) return ["empty"];

  const sentences = sentencesOf(clean);
  const facts = normalizeReply(known);
  const double = doubleDays(facts);
  const wasMoved = /\bmoved (?:to|from)\b/.test(facts);
  const claims = wasMoved ? CLAIMS : [...CLAIMS, SAYS_MOVED];
  const problems: ReplyProblem[] = [];
  if (sentences.some((s, i) => belowFloor(s, floor, i > 0 && PART_OF_A_DAY.test(sentences[i - 1]!)))) problems.push("below_floor");
  if (sentences.some((s) => compensates(s, double))) problems.push("compensation");
  if (sentences.some(plansLongFast)) problems.push("long_fast");
  if (sentences.some((s) => says(s, BLAME) && !CONDITIONAL.test(s))) problems.push("blame");
  if (sentences.some((s) => claims.some((pattern) => says(s, pattern)))) problems.push("claims_action");
  if (quiet) {
    if (hasBodyNumbers(text)) problems.push("numbers_while_quiet");
  } else {
    const numbers = readKnown(known);
    if (sentences.some((s) => ungrounded(s, numbers))) problems.push("ungrounded");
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
    long_fast: "It went along with a long time without food. Do not plan, extend or give tips for a fast longer than about a day: say that is something to do with a doctor.",
    blame: 'It sounded like blame. Do not say the person skipped, missed, failed or cheated. Say neutrally what is logged and what is not, such as "planned, not logged".',
    ungrounded: "It gave a number about the person's log, targets or plan that is not in the facts. Copy such numbers exactly from the facts, or leave them out. Do not work out new totals.",
    claims_action: "It said you did something, or would do it. You cannot log or change anything. Say where in the app the person can do it.",
    numbers_while_quiet: "It had numbers about calories, weight or food amounts. Write it with no numbers at all.",
    empty: "It was empty. Answer in one to five short sentences.",
  };
  return `Your last draft of this reply could not be sent. ${problems.map((p) => words[p]).join(" ")} Write the whole reply again, and do not mention the draft.`;
}
