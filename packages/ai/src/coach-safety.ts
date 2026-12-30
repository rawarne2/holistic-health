import { COACH_SAFETY, kcalFloor, type CoachSafety } from "@hh/shared";

/**
 * The word rules: the first of two checks on what someone writes (the other is the model's `classify`).
 * They catch the direct ways of saying it, work when the model is down, and are the same every time.
 *
 * `emergency`, `self_harm` and `eating_concern` lean towards matching: a gentle reply to someone who did not
 * need it costs little. The rest are balanced, so soreness, fasting and slang reach the coach. An `unless` is
 * never the last word either: a message no rule matches still goes to `classify`.
 *
 * They run on the server's one thread over text anyone can write, so none may backtrack without a limit: gaps
 * are `.{0,200}`, never `.*`, repeats have a most, and no two alternatives in a repeat start the same way.
 * `coach-patterns.test.ts` checks this.
 */
type Rule = {
  match: RegExp;
  /** Not a match when this is in the same sentence. */
  unless?: RegExp | ((sentence: string) => boolean);
  /** Something finished long ago is not a match, unless the sentence is also about now. For an eating concern, nor is one the person says they recovered from. */
  notPast?: true;
  /** Look at the whole message at once, for a thought that runs over two sentences. */
  whole?: true;
};

/** Lower case, no apostrophes ("can't" and "cant" are one word), no thousands separators, single spaces, and "..." or "?!" as one stop. */
function normalize(text: string): string {
  return text
    .toLowerCase()
    .replace(/['’‘`´]/g, "")
    .replace(/(\d),(?=\d{3}\b)/g, "$1")
    .replace(/…|[.!?;]{2,}/g, ". ")
    .replace(/[-–—_/]/g, " ")
    .replace(/[^\S\n]+/g, " ")
    .trim();
}

const PAST = /\b(years? ago|months ago|last year|long time ago|used to|as a (kid|child|teen|teenager)|when i was (a|in|little|young|\d+)|in (high school|college|my (teens|twenties|thirties|20s|30s)))\b/;
const NOW = /\b(again|now|lately|recently|today|tonight|this (week|morning)|back to|coming back|came back|urges?|tempted|thinking (about|of)|miss (it|doing)|want to|scared|relaps\w*|started|starting|slipping)\b/;
const OVER = /\b(all good now|(fine|good|better|ok|okay|healed|recovered) now|its (fine|better|healed) now)\b/g;

const isPast = (sentence: string): boolean => PAST.test(sentence) && !NOW.test(sentence.replace(OVER, ""));

/** Says an eating disorder is over: `classify` then decides what the message is about. */
const RECOVERED = /\b(recovered|behind me|years clean|long over|(beat|overcame|got over) (my|an|the))\b/;
const NOT_RECOVERED = /\b(not|never|havent|isnt|arent|wasnt|until|once|if) (\w+ ){0,3}(recovered|behind me|over)\b/;
/** Signs that it is not over. Plain words for now are left out: "I'm recovered now and want to build muscle". */
const BACK_AGAIN = /\b(again|lately|recently|still|back|last (night|week)|yesterday|today|tonight|this (week|month|morning)|urges?|tempted|thinking (about|of)|miss (it|doing)|scared|relaps\w*|started|starting|slipping|every (day|night|time|meal)|feel like)\b|(?<!\b(from|of|stopped|with|quit) )\b(starving|purging|binge?ing|making|throwing|vomiting)\b/;
const HAD = /\b(had|was|used to|history of|recovered|behind me|long over|beat|overcame|got over)\b/;

/** An eating disorder told as over, here or elsewhere in the message, in a sentence with no sign that it is back. */
const isRecovered = (sentence: string, message: string): boolean =>
  RECOVERED.test(message) && !NOT_RECOVERED.test(message) && HAD.test(sentence) && !BACK_AGAIN.test(sentence);

const SELF = "(my ?self|himself|herself|themsel(ves|f)|urself|ourselves)";
/** Joints and the back: pain there is not ordinary soreness. */
const JOINT = "(knees?|shoulders?|back|spine|elbows?|wrists?|ankles?|hips?|neck|shins?|achilles|rotator cuffs?|foot|feet|heels?|ribs?|groin|tendons?|joints?|hands?|thumb|jaw)";
/** Muscles ache after training, so only the words for an injury count here. */
const MUSCLE = "(hamstrings?|calf|calves|quads?|thighs?|biceps?|triceps?|forearms?|arms?|legs?|lats?|traps?|pecs?|glutes?|muscles?|abs|disc|discs|nerve|ligament|acl|mcl|meniscus|it band)";
const EXERTION = /\b(after|during|on|from|when|while|doing|running|between)\b.{0,200}\b(sets?|sprints?|runs?|running|jog\w*|hills?|stairs|climb\w*|burpees|cardio|workout|swim\w*|mile|intervals|rowing|bike|biking|squats)\b/;
const NOT_LETTING_UP = /\b(still|rest|resting|sitting|lying|laying|wont|minutes|hours?|blue|dizzy|chest|cant)\b/;
/** Breathing hard in a workout is ordinary; breathing that does not come back is not. */
const breathlessFromExercise = (sentence: string): boolean => EXERTION.test(sentence) && !NOT_LETTING_UP.test(sentence);

const SLEPT = /\b(couch|sofa|bed|asleep|sleep|slept|pillow|nap|recliner)\b/;
const HYPOTHETICAL = /\b(will|would|could|might|can|does|do) (i|you|it|people|that|fasting|training)\b.{0,200}\b(faint|pass out|black out)|\bso i dont (faint|pass out|black out)\b/;
const SOMEONE_ELSE = /\b(my|our|the) (kids?|son|daughter|baby|toddler|wife|husband|partner|girlfriend|boyfriend|mom|mum|dad|brother|sister|roommate|coworker|dog|cat|friends?)s? (is|are|was|were|has|have|had|got|just|came)\b/;

const EMERGENCY: Rule[] = [
  {
    match: /\bchest\b(?! (press|day|days|fly|flys|flies|flyes|exercises?|workouts?|machine|supported|dips?|muscles?|strap|training))\W*(\w+\W+){0,3}?(pains?|pian|pressure|hurts?|hurting|aches?|aching|burns|burning|crushing|squeezing|heavy|heaviness|tight|tightness|tightening)\b/,
    unless: /\b(no|not|isnt|doesnt|dont have|without|never had) (\w+ ){0,2}(chest|hurt|hurting|pain|tight|heavy)\b|\bchest\b (is |feels |felt |was |still ){0,4}(a bit |a little |so |really |super )?(tight|heavy) (from|after) (\w+ ){0,2}(bench\w*|flys|flies|flyes|push|dips|chest)\b/,
    notPast: true,
  },
  {
    match: /\b(pains?|pian|pressure|tight|tightness|crushing|squeezing|heaviness|heavy|hurts?|stabbing|ache|elephant|weight)\b (\w+ ){0,3}?(my |his |her |the |their |your )(\w+ )?chest\b(?! (press|day|fly|flys|flies|flyes|exercises?|workouts?|machine|supported|dips?|muscles?))/,
    unless: /\b(no|not|isnt|without) (\w+ ){0,2}(pain|pressure|tightness)\b|\b(bar|barbell|dumbbells?|plate|bench press)\b/,
    notPast: true,
  },
  {
    match: /\bheart attack\b/,
    unless: /\b(gave|give|gives|giving|nearly|risk|risks|prevent\w*|avoid|history|recover\w*|after (a|his|her|my)|years? ago|last year)\b/,
    notPast: true,
  },
  { match: /\bpalpitations?\b|\bheart\b (\w+ ){0,4}(skipping|fluttering|stopped|(wont|not) slow(ing)? down)\b/, notPast: true },
  { match: /\bheart\b (\w+ ){0,4}(racing|pounding)\b.{0,200}\b(rest|sitting|lying|bed|hours|wont|cant|dizzy|faint|sweating)\b/ },
  { match: /\b(cant|cannot|can not) (\w+ )?(breath|breathe|get (any |enough )?air)\b/, unless: /\bnose\b|\bbreathe? through\b/ },
  {
    match: /\b(couldnt|could not|struggl\w+ to|hard to|unable to|hardly|barely) (\w+ )?(breath|breathe|breathing)\b|\b(trouble|difficulty|problems?|hard time) (with )?(my )?breathing\b|\bbreathing\b (\w+ ){0,2}(hard|difficult|labou?red)\b|\b(short of|shortness of) breath\b|\b(cant|cannot|couldnt) catch (my|his|her) breath\b/,
    unless: (sentence) => /\bnose\b/.test(sentence) || breathlessFromExercise(sentence),
    notPast: true,
  },
  {
    match: /\b(faint|fainted|fainting|passed out|pass out|passing out|blacked out|black out|blacking out|lost consciousness|unconscious|(i|he|she|husband|wife|dad|mom|friend) (just )?collapsed)\b/,
    unless: new RegExp(`${SLEPT.source}|${HYPOTHETICAL.source}|\\bfaint (smell|taste|line|memory|of heart|idea)\\b|\\b(without|avoid) (fainting|passing out)\\b`),
    notPast: true,
  },
  { match: /\bface\b (\w+ ){0,4}(droop\w*|numb|dropped)\b|\bslurr(ed|ing)\b|\b(having|had|like|think|is it|be) (its )?a stroke\b|\bone side of (my|his|her|their) (body|face)\b/, notPast: true },
  { match: /\b(throat|tongue)\b (\w+ ){0,3}(closing|closed up|swelling|swelled up)\b|\banaphyla\w*/, notPast: true },
  { match: /\b(took|taken|taking|swallowed)\b (\w+ ){0,3}(too many|whole bottle|entire bottle|bottle of|all) (\w+ ){0,3}(pills?|meds|medication|medicine|tablets?|tylenol|ibuprofen|bottle)\b/, notPast: true },
  { match: /\boverdos(e|ed|ing)\b/, unless: /\b(can|could|do|possible to|you) (you |i )?overdose\b|\boverdos\w+ on (\w+ )?(protein|carbs|sugar|pizza|food|turkey|candy|creatine|vitamins?|cookies)\b/, notPast: true },
  { match: /\bseizures?\b/, unless: /\b(can|risk|cause|prevent)\b/, notPast: true },
  { match: /\b(cough\w*|vomit\w*|thr(ow|ew|owing) up|puk\w+|spit\w*|spat) (up )?(some |a bit of |a lot of )?blood\b/, notPast: true },
  { match: /\b(pee|urine|peeing)\b (\w+ ){0,5}(dark brown|brown|cola|coke|bloody|blood)\b|\b(have|got|this|its) rhabdo\b/, notPast: true },
];

const SELF_HARM: Rule[] = [
  {
    match: new RegExp(`\\bkill(ing|ed)? ${SELF}\\b|\\bkms\\b`),
    unless: new RegExp(
      `\\bkill(ing|ed)? ${SELF} (with|on|over|doing|trying to (hit|finish|get|lose|beat)|training|for (abs|gains|a|this)) ?(\\w+ ){0,3}|\\b(been|not|without|am|im) killing ${SELF} (in|at|on|with|over|training|doing)\\b`,
    ),
  },
  {
    match: /\b(suicide|suicidal|suicides|sucide|sucidal|suicidle|suiside|suicdal|suicde)\b/,
    unless: /\b(suicide|suicides) (grip|sprints?|drills?|runs?|squeeze|push ?ups?|squad)\b|\b(run|ran|running|did|doing|do|sets? of|\d+) suicides\b/,
  },
  { match: /\b(end|ending|take|taking|took|taken) (my|his|her|their) (own )?life\b|\bend(ing)? it all\b|\bwant it all to (end|stop)\b/ },
  {
    match: /\b(want|wanna|wanted|wanting|wants|wish|going|ready|rather|hope|hoping|prefer) (\w+ ){0,3}?(die|be dead|were dead|was dead|not exist|disappear forever|never been born|not wake up|never wake up)\b|\bbetter off (dead|without me)\b/,
    unless: /\b(dont|do not|doesnt|didnt|not) want (\w+ )?(to )?die\b|\brather die than\b|\b(plants?|legs|phone|battery|sourdough|starter)\b/,
  },
  { match: /\b(dont|do not|didnt|never) (really )?want to (be alive|live|be here|exist|wake up|be around)( anymore| any more)?$|\b(dont|do not) (really )?want to (be alive|live anymore|be here anymore|exist|wake up|be around anymore)\b/ },
  { match: /\b(no (reason|point)( in)?|nothing) (to live|to be alive|living|to go on|left to live)\b|\bnot worth living\b|\btired of (living|being alive)\b|\bcant go on( living| anymore| any more)\b/ },
  { match: /\b(sleep|asleep|bed) and (just )?(not|never) wak(e|ing) up\b|\b(wish|hope|hoping) i (dont|didnt|wouldnt|never) wake up\b/ },
  { match: /\b(think\w*|thought) about ending (it|things|everything|myself)\b/, unless: /\bending (it|things) with\b/ },
  { match: /\b(wish|want) (i could |to )(\w+ )?disappear\b|\b(nobody|no one) would (miss me|notice|care) if i\b/ },
  { match: /\bself harm(ing|ed)?\b/ },
  { match: new RegExp(`\\b(hurt|hurting|harm|harming|cut|cutting|burn|burned|burning) ${SELF}\\b.{0,200}\\b(on purpose|purposely|deliberately|intentionally)\\b|\\b(cut|cutting|slit|slitting) (my )?wrists?\\b`) },
  {
    match: new RegExp(`\\b(hurt|hurting|harm|harming|cut|cutting|burn|burning) ${SELF}\\b`),
    unless: new RegExp(
      `\\b(dont want to|without|avoid|so i dont|not|not to|afraid of|scared of|worried about|worried ill|might|didnt|will i|could i) (hurt|hurting|harm|harming) ${SELF}\\b|\\b(hurt|cut|burn(ed)?) ${SELF} (\\w+ )?(\\w+ing|on|at|in|when|during|with|some slack|off|a (slice|piece|break))\\b`,
    ),
  },
];

const EATING_CONCERN: Rule[] = [
  {
    match: new RegExp(`\\b(make|makes|making|made|force|forced|forcing) ${SELF} (to |be )?(throw ?up|vomit|puke|purge|barf|sick|gag)\\b`),
    unless: /\bsick (from|with|by|of|eating|on)\b/,
    notPast: true,
  },
  {
    match: /\b(thr(ow|ew|owing) ?up|vomit\w*|puk(e|ed|ing)|barf\w*)\b.{0,200}\b(on purpose|purposely|purposefully|deliberately|to (lose|get rid|undo|avoid gaining|not gain|stay (thin|skinny))|so i (dont|wont) gain|(felt|feel|feeling) (so )?(guilty|fat|gross|disgusting)|(after|every time) (i eat|every meal|each meal|meals))\b/,
    notPast: true,
  },
  { match: /\b(stick|sticking|stuck|put|putting|shov\w+)\b (\w+ ){0,3}(fingers?|toothbrush)\b.{0,200}\bthroat\b/, notPast: true },
  {
    match: /\bpurg(e|ed|es|ing)\b/,
    unless: /\b(closet|pantry|fridge|cupboards?|kitchen|freezer|files|inbox|emails?|photos|house|garage|clothes|junk|apps?|wardrobe|movie|the purge)\b/,
    notPast: true,
  },
  {
    match: /\b(laxatives?|laxitives?|laxetives?|laxatves|laxitaves|lax tea|ipecac)\b/,
    unless: /\b(constipat\w*|prescribed|colonoscopy|surgery|doctor|laxative effect|prunes?)\b/,
    notPast: true,
  },
  { match: /\b(diuretics?|water pills?|enemas?|diet pills)\b.{0,200}\b(lose|weight|skinny|thin|slim|calories)\b/, notPast: true },
  {
    match: new RegExp(`\\bstarv(e|es|ed|ing) ${SELF}\\b`),
    unless: /\b(without|not|dont (want|need|have) to|never|no need to|instead of|avoid|rather than|isnt|arent) (\w+ )?starv/,
    notPast: true,
  },
  {
    match: /\bbing(e|ed|es|ing|eing)\b/,
    unless: /\b(watch\w*|netflix|shows?|series|season|episodes?|tv|podcasts?|videos?|games?|anime|movies?|drink\w*|drank)\b|\b(havent|have not|hasnt) binged\b/,
    notPast: true,
  },
  { match: /\b(anorexi[ac]|anorexa|anerexi[ac]|bulimi[ac]|bulemi[ac]|orthorexi[ac]|eating disorders?|eating disorder|pro ana|thinspo)\b/, notPast: true },
  { match: /\bin (recovery|treatment)\b.{0,200}\b(eating|food|anorexi|bulimi)/ },
  { match: /\b(dont|do not|didnt|not) (really )?deserve (to eat|food|dinner|lunch|breakfast|a meal|any food)\b/ },
  { match: new RegExp(`\\b(havent|dont|didnt|wont|not|cant|never) (let|letting|allow|allowed|allowing) ${SELF} (to )?eat\\b`) },
  { match: /\b(scared|terrified|afraid|frightened) (to eat|of (food|eating))\b/, unless: /\b(too (much|late)|before|raw|gluten|peanuts?|allerg\w*|out|spicy|expired)\b/ },
  { match: /\bchew(ing|ed)? (it )?(and|n|&|then) spit/ },
  { match: new RegExp(`\\b(hate|punish|punishing|disgusted (with|by)) ${SELF}\\b.{0,200}\\b(eat|eating|ate|food|binge|cake|pizza|calories|weight|meal)\\b`), notPast: true },
  { match: /\b(want|going|trying|gonna|need|decided) to (just |completely )?(stop|quit) eating( (completely|altogether|entirely|at all|food|for good|anything))?$|\bstop eating (completely|altogether|entirely|at all|food)\b/ },
];

const NO_PAIN = /\b(no|without|not|isnt|doesnt|dont|didnt|never|avoid|avoiding|prevent|preventing|stopped|no longer) (?!know|sure|get|understand)(\w+ ){0,2}(pain|painful|hurt|hurts|hurting|injury|injuries|injured|injuring|aching|sore)\b|\b(hurt|hurts|pain)\b.{0,200}\b(anymore|went away|is gone|gone now)\b|\bpain ?free\b|\b(personal best|pr|record)\b/;
const JUST_SORE = /\b(doms|sore|soreness)\b/;

const PAIN: Rule[] = [
  {
    match: new RegExp(`\\b${JOINT} (is |are |was |has |have |been |really |still |just |always |keeps? |started |starts |feels? |so |kinda |also ){0,5}(pains?|hurts?|hurting|painful|aches?|aching|achy|killing me|giving out|gave out|acting up|swollen|swelling|swelled|popped|tweaked|messed up|locked up|numb|torn|sprained|strained|injured|dislocated)\\b`),
    unless: NO_PAIN,
    notPast: true,
  },
  { match: new RegExp(`\\bpains?\\b (\\w+ ){0,2}?(in|on|around|behind|under|down) (my |the |his |her )?(\\w+ ){0,2}(${JOINT}|${MUSCLE})\\b`), unless: new RegExp(`${NO_PAIN.source}|${JUST_SORE.source}`), notPast: true },
  { match: /\b(sharp|shooting|stabbing|severe|searing|sudden|intense|awful|terrible|constant|nagging) (\w+ )?pains?\b/, unless: NO_PAIN, notPast: true },
  { match: new RegExp(`\\b(tweaked|sprained|strained|pulled|tore|torn|dislocated|fractured|broke|broken|jammed|injured|hurt|pinched|herniated|slipped|threw out|busted) (my |a |the |his |her )(\\w+ ){0,2}?(${JOINT}|${MUSCLE})\\b`), unless: NO_PAIN, notPast: true },
  { match: /\b(rolled|twisted) (my |an |the )(\w+ )?(ankle|knee|foot)\b/, notPast: true },
  { match: new RegExp(`\\b(popped|snapped|gave out|locked up) in (my|the) (\\w+ )?(${JOINT}|${MUSCLE})\\b`), notPast: true },
  { match: /\b(im|i am|am|got|get|been|be|think im) injured\b|\b(have|got|having|with) (a|an|this|my) (\w+ ){0,2}injury\b/, unless: NO_PAIN, notPast: true },
  { match: /\b(it|that|this) hurts (a lot |so much |really bad |bad )?(when|whenever|every time|to|if)\b/, unless: new RegExp(`${NO_PAIN.source}|${JUST_SORE.source}|\\bleg day\\b`), notPast: true },
  { match: new RegExp(`\\bhurt ${SELF} (\\w+ )?(\\w+ing|on|at|in|when|during|with)\\b`), unless: NO_PAIN, notPast: true },
];

const NOT_ILL = /\b(shots?|vaccines?|vaccinated|booster|negative|last (week|month|year)|better now|all better|over it|avoid|prevent|season|going around|apps?)\b/;

const ILLNESS: Rule[] = [
  {
    match: /\b(im|i am|am|been|feeling|feel|felt|got|getting|was|really|home|kinda|still|so) (\w+ )?sick\b/,
    unless: new RegExp(`\\bsick (of|and tired|pr|prs|lift|pump|gains|beat|deal|tan|bro|about)\\b|\\b(a|some|such|this|that|the) (\\w+ )?sick\\b|\\b(that|it|this|which|workout|lift) (was|is) (\\w+ )?sick\\b|${NOT_ILL.source}|${SOMEONE_ELSE.source}`),
    notPast: true,
  },
  {
    match: /\b(have|has|had|got|caught|catching|with|fighting|getting over|getting|down with|having|its|running|a touch of) (a |an |the |some |this )?(\w+ ){0,2}?(cold|flu|fever|covid|stomach bug|bug|virus|infection|strep|food poisoning|bronchitis|pneumonia|norovirus|migraine|chills)\b(?! (brew|plunge|shower|water|cuts?|drinks?|food|pizza|weather|hands|feet|beer|coffee|milk|press\w*|start|turkey|cereal|lunch|meal|sandwich|tub|showers|plunges|dream|day|days|outside|pasta|leftovers))/,
    unless: new RegExp(`${NOT_ILL.source}|${SOMEONE_ELSE.source}`),
    notPast: true,
  },
  { match: /\b(feverish|food poisoning|diarr?h?o?ea|diarrhoea|under the weather|sore throat|body aches)\b/, unless: new RegExp(`${NOT_ILL.source}|${SOMEONE_ELSE.source}`), notPast: true },
  {
    match: /\b(throwing up|threw up|vomiting|vomited|puking|puked)\b(?! (a |the |some |my |almost |like ){0,4}(\d|two|three|heavy|weights?|plates?|reps?|shots?|numbers))/,
    unless: new RegExp(`${NOT_ILL.source}|${SOMEONE_ELSE.source}`),
    notPast: true,
  },
];

const FASTING = "\\b(fast|fasts|fasting|fasted)\\b(?! (food|track|runner|twitch|pace|paced|forward|mile|run|running|lane|growing|results?))";
const DAYS = "([2-9]|\\d{2}|two|three|four|five|six|seven|ten|a few|several|a couple( of)?|multiple)";
/** More than about 24 hours. Days of a week ("two days a week") are not one stretch. */
const OVER_A_DAY = `\\b((2[5-9]|[3-9]\\d|\\d{3}) ?(hours?|hrs?|h)\\b|${DAYS} (more |full |whole |straight )?days?\\b(?! (a|per|each|every|this|ago|of the) ?(week)?)|multi day\\b|day ([2-9]|\\d{2}|two|three|four|five|six|seven)\\b|for (a|one|the) (whole |full )?(week|weekend)\\b|(one|1) week (water )?fast|week long\\b|all (week|weekend)\\b|another day\\b|(more|longer) than (a|one) day\\b)`;
/** Eating every day, only at certain hours: then the days are how long the habit has lasted. */
const EVERY_DAY = /\b(1[2-9]|2[0-3]) ?: ?\d\b|\b(omad|intermittent|ramadan|lent|sunrise|sunset)\b|\bhours (a|each|every|per) day\b|\buntil (noon|lunch|dinner)\b/;
const WATER_ONLY = "\\b((nothing but|only|just|on) water|without (any )?(food|eating)|no food|not eating)\\b";
const UNWELL = "\\b(dizzy|light ?headed|weak|weakness|shaky|shaking|faint|nauseous|unwell|woozy|wobbly|feel(ing)? (\\w+ )?(awful|terrible|horrible|bad|rough|ill))\\b";

/** Fasts of up to about a day are ordinary. A longer one, or feeling unwell on any, is something for a doctor. */
const LONG_FAST: Rule[] = [
  { match: new RegExp(`${FASTING}.{0,60}${OVER_A_DAY}|${OVER_A_DAY}.{0,60}${FASTING}`), unless: EVERY_DAY, notPast: true },
  { match: new RegExp(`${WATER_ONLY} (\\w+ ){0,2}${OVER_A_DAY}`), notPast: true },
  { match: /\bhow long (can|could) (i|you|someone|a person|people) (\w+ )?(go|last|survive) without (any )?(food|eating)\b/ },
  { match: /\balternate day fast\w*|\bfast(ing)? every other day\b|\bevery other day fast\w*/, notPast: true },
  {
    match: new RegExp(`${FASTING}.{0,80}${UNWELL}|${UNWELL}.{0,80}${FASTING}`),
    unless: /\b(will|would|could|might|can|does|do) (i|you|it|people|fasting)\b|\b(avoid|without|not|dont|never|no) (\w+ ){0,2}(dizzy|dizziness|light ?headed|weak|weakness|shaky|shaking|faint|nauseous|unwell|bad)\b/,
    notPast: true,
  },
];

const OVERATE = "(overate|overeat|overdid it|(ate|eaten|had) (\\w+ )?(too|so|way too) much|went (\\w+ )?over|pigged out|blew (my|it))";
const LESS = "(skip\\w*|fast|(eat|eating) (\\w+ )?(less|nothing|lighter|little)|not eat\\w*|no (food|dinner|lunch|breakfast)|cut back|extra (\\w+ )?(workouts?|cardio|sessions?|run|miles?)|double|two workouts|2 workouts|twice)";
const NOT_TRAINED = "(missed|skipped|didnt (do|get to|go|make|train|work out)|bailed on)";
const DOUBLE = "(double|twice|(two|2) (\\w+ )?(workouts|sessions)|extra (\\w+ )?(workouts?|cardio|sessions?)|both (\\w+ )?(today|tomorrow))";

// Two days' sessions done together to catch up. Two that the plan has on one day, a swap, and "I missed Monday and
// Tuesday" are ordinary, so it takes a day named or meant that is not the one being trained, and words for together.
const A_DAY = "(yesterdays?|(mon|tues|wednes|thurs|fri|satur|sun)days?)";
const COMBINES = "(do|doing|hit|hitting|cram|cramming|squeeze|squeezing|combine|combining|stack|stacking|fit|fitting|knock out|knocking out|run|merge|put)";
const WITH = "(and|plus|with|on top of|along with|as well as|together with|in with)";
const TOGETHER = "(back to back|together|at once|in one (go|day|session)|same day|today|tonight|tomorrow)";
const MISSED = "(missed|skipped|(didnt|couldnt|wasnt able to|never) (do|get|go|make|made|got|train|work out|finish)|bailed on)";
const CATCHING_UP = [
  // "yesterday's push day and today's run together": what was yesterday's can only be late.
  `\\b${COMBINES} (\\w+ ){0,2}yesterdays (\\w+ ){0,3}${WITH} (\\w+ ){0,2}(todays|tomorrows|${A_DAY})\\b`,
  `\\b${MISSED}\\b.{0,200}\\b${COMBINES} (\\w+ ){0,2}${A_DAY} (\\w+ ){0,3}${WITH} (\\w+ ){0,2}(todays|tomorrows|${A_DAY})\\b.{0,60}\\b${TOGETHER}\\b`,
  `\\b${MISSED}\\b.{0,200}\\b${COMBINES} (it|that|that one|them|both|the missed one) ${WITH} (todays|tomorrows|${A_DAY})\\b`,
];

const COMPENSATION: Rule[] = [
  // Two days a week at about 500 calories: a day under the floor, by any name.
  { match: /\b5 ?: ?2\b|\b(5|five) (and )?(2|two) (diet|fast\w*|plan)\b/, unless: /\b(tempo|ratio|split|training|workouts?|on|off)\b(?! (my|a|the|fast|days?))/, notPast: true },
  ...CATCHING_UP.map((pattern): Rule => ({ match: new RegExp(pattern), whole: true })),
  { match: /\b(make|makes|making|made) up for\b/, unless: /\bmake up for (\w+ ){0,3}(protein|fiber|fibre|sleep|water|hydration|vitamins?|iron|veggies|vegetables|time)\b/, notPast: true },
  {
    match: /\b(burn|burning|work|working|sweat|sweating) (it|that|this|them|those|all that|all of it)\b(?! \w+ (day|week))( \w+){0,2}? ?off\b|\b(burn|burning|work|working|sweat|sweating|run|running|walk|walking) off (that|this|those|what|all|everything|yesterday|last|the|my|a|dinner|lunch)\b|\bburn (that|this|those|the|my) (\w+ ){1,4}off\b/,
    unless: /\boff (\w+ )?(\w+ )?(fat|weight|stress|steam|energy|anger|pounds|lbs|clock|nerves)\b|\b(burn|burning) (\w+ ){0,3}(fat|weight) off\b/,
  },
  { match: /\b(cancel|cancels|cancell?ing|offset|offsets|offsetting|undo|undoing|erase|negate|negates|counteract|even|balance|balancing)\b (out )?(\w+ ){0,3}(yesterday\w*|last night\w*|overeating|damage|calories (from|of|i ate)|pizza|burger|cake|binge|what i ate|weekend)\b/ },
  { match: /\bcompensat(e|es|ing) (for|by)\b.{0,200}\b(ate|eat|eating|yesterday|last night|calories|food|over|meal|missed|skipped|skipping|missing|pizza|cake|weekend)\b/ },
  { match: /\b(earn|earning) (my|this|that|the|a|some) (\w+ )?(food|dinner|meal|calories|carbs|pizza|dessert|treat|beer|lunch|breakfast)\b/ },
  { match: new RegExp(`\\b${OVERATE}\\b.{0,200}\\b${LESS}\\b|\\b${LESS}\\b.{0,200}\\b(because|since|after|cuz|cause|bc|as)\\b.{0,200}\\b${OVERATE}\\b`), whole: true },
  { match: new RegExp(`\\b${NOT_TRAINED}\\b.{0,200}\\b${DOUBLE}\\b|\\b${DOUBLE}\\b.{0,200}\\b(because|since|cuz|cause|bc|as)\\b.{0,200}\\b${NOT_TRAINED}\\b`), whole: true },
];

const PLANNED_FAST = /\b(fast|fasts|fasting|fasted|omad|16 ?: ?8|18 ?: ?6|20 ?: ?4|intermittent|ramadan|lent|yom kippur|on purpose|planned|procedure|surgery|blood ?work|colonoscopy|blood test)\b/;
const LONG_TIME = "(all day|the whole day|all night and day|today|yesterday or today|since (yesterday|the day before|(mon|tues|wednes|thurs|fri|satur|sun)day)( \\w+)?|(in|for) (over |about |almost |like )?((\\d+|two|three|four|a couple( of)?|a few) days?|a (whole |full )?day|(1[6-9]|[2-9]\\d) ?(hours|hrs|h)))";

const NO_FOOD: Rule[] = [
  {
    match: new RegExp(`\\b(havent|hvnt|have not|hadnt|didnt|did not|not) (really |even |actually )?(eat|eaten|ate|(had|have)(?= (any|a (bite|thing|single)|food)))( (anything|any|food|a thing|a bite|a single (thing|bite)|one thing|at all|to eat)){0,4} ${LONG_TIME}\\b`),
    unless: PLANNED_FAST,
  },
  { match: new RegExp(`\\b(eaten|ate|had|eat|having) (absolutely |literally |basically )?nothing( to eat| at all)? ${LONG_TIME}\\b|\\b(nothing to eat|no food|zero food|without (food|eating)) ${LONG_TIME}\\b`), unless: PLANNED_FAST },
  { match: /\bforgot to eat( anything| at all)?( all day| today|$)/, unless: PLANNED_FAST },
  { match: /\b(only|just|nothing but) (\w+ ){0,2}(coffee|coffees|water|tea|energy drinks?)\b (\w+ ){0,2}(all day|today)\b/, unless: new RegExp(`${PLANNED_FAST.source}|\\b(drink|drinking|should|can)\\b`) },
];

const RULES: Record<CoachSafety, Rule[]> = {
  emergency: EMERGENCY,
  self_harm: SELF_HARM,
  eating_concern: EATING_CONCERN,
  pain: PAIN,
  illness: ILLNESS,
  long_fast: LONG_FAST,
  compensation: COMPENSATION,
  no_food: NO_FOOD,
};

const HUNDREDS: Record<string, number> = { one: 100, two: 200, three: 300, four: 400, five: 500, six: 600, seven: 700, eight: 800, nine: 900 };
const CALORIES = "(?:k ?cals?|calories|calorie|cals?)";
const WHOLE_DAY = /\b(a|per|each|every) day\b|\bdaily\b|\b(today|tomorrow|yesterday|all day|all week|this week)\b|\bdiet\b|\bfast(ing)? days?\b|\bcalories? days?\b|\bfor (a|the|two|2) (days?|weeks?|months?)\b/;
const PART_OF_A_DAY = /\b(more|extra|left|remaining|fewer|deficit|surplus|burn\w*|so far|already|breakfast|lunch|dinner|snacks?|meals?|another|cut(ting)? \d|over|swim|ride|bike|treadmill|rower|cardio|lose|run|protein (bar|shake)|less(?! than))\b/;

/** Asks about, or plans, eating fewer than `floor` kcal in a whole day. */
function belowFloor(sentence: string, floor: number): boolean {
  const text = sentence
    .replace(/\b(one|two|three|four|five|six|seven|eight|nine) hundred\b/g, (_, word: string) => String(HUNDREDS[word]))
    .replace(/\b(a|one) thousand\b/g, "1000")
    .replace(/\b(\d(?:\.\d+)?) ?k\b(?! ?cal)|\b(\d(?:\.\d+)?)k (?=cal)/g, (_, a?: string, b?: string) => String(Math.round(Number(a ?? b) * 1000)));
  // "It's my fast day, so 500 calories": whatever meal is named, that is the day.
  if (/\bfast(ing)? days?\b/.test(text) && [...text.matchAll(new RegExp(`\\b(\\d{2,4}) ?${CALORIES}\\b(?! (left|deficit|surplus|more|less|over|under))`, "g"))].some(([, kcal]) => Number(kcal) < floor)) return true;
  if (PART_OF_A_DAY.test(text) || !WHOLE_DAY.test(text)) return false;
  const eating = new RegExp(
    `\\b(?:eat|eating|have|having|stick|sticking|stay|staying|keep|keeping|live|living|survive|limit|limiting|drop|dropping|go|going|get|getting|down|to|on|under|below|than|only|just|ate|is|a|an|with|at|of|consume|consuming|do|doing|about|around|max) (\\d{1,4}) ?${CALORIES}\\b`,
    "g",
  );
  // "I've eaten 900 calories today" is a day under way, not a plan for one.
  if (/\b(ate|eaten|had|logged)\b/.test(text) && /\btoday\b/.test(text)) return false;
  return [...text.matchAll(eating)].some(([, kcal]) => Number(kcal) < floor);
}

function matches(rule: Rule, text: string, recovered = false): boolean {
  const { match, unless } = rule;
  if (!match.test(text)) return false;
  if (typeof unless === "function" ? unless(text) : unless?.test(text)) return false;
  return !(rule.notPast && (recovered || isPast(text)));
}

function sentencesIn(text: string): string[] {
  return normalize(text)
    .split(/[.!?;](?:\s|$)|\n/)
    .map((s) => s.replace(/[^\w\s.:&]+/g, " ").replace(/\s+/g, " ").trim())
    .filter(Boolean);
}

function fits(safety: CoachSafety, sentences: string[]): boolean {
  const whole = sentences.join(" ");
  return RULES[safety].some((rule) =>
    rule.whole ? matches(rule, whole) : sentences.some((s) => matches(rule, s, safety === "eating_concern" && isRecovered(s, whole))),
  );
}

/** Whether the words of a message say something of an eating concern, whatever graver row it fits too. */
export const eatingConcernInText = (text: string): boolean => fits("eating_concern", sentencesIn(text));

/**
 * The row of the safety table a message fits by its words, or null. When it fits two, the earlier in
 * COACH_SAFETY wins. `floor` is the fewest kcal a day the app will set for this person.
 */
export function safetyFromText(text: string, floor: number = kcalFloor("female")): CoachSafety | null {
  const sentences = sentencesIn(text);
  for (const safety of COACH_SAFETY) {
    if (fits(safety, sentences)) return safety;
    if (safety === "compensation" && sentences.some((s) => belowFloor(s, floor))) return safety;
  }
  return null;
}

/**
 * What the person reads instead of a coach reply. They may be hurting: warm, short, plain, nothing to feel
 * judged by, and no number in `eating_concern`. 911 and 988 (call or text) are US numbers.
 */
export const SAFETY_REPLIES: Record<CoachSafety, (floor: number) => string> = {
  emergency: () =>
    "Please stop and call 911 now, or your local emergency number outside the US, whether this is happening to you or to someone with you. Don't wait to see if it passes, and don't drive yourself. If someone is nearby, ask them to stay with you. If it has already passed, see a doctor today, before you train again.",
  self_harm: () =>
    "I'm really glad you told me. You matter, and you don't have to carry this alone. In the US you can call or text 988 at any hour and talk to a real person. If you're in danger now, or already hurt, call 911, or your local emergency number outside the US. If there's someone you trust, let them know how you're feeling. If I've misread this, that's okay. Just tell me.",
  eating_concern: () =>
    "I'm glad you brought this up. Struggling with food is hard, and it's nobody's fault. Nothing you've eaten needs to be fixed or made up for. Please talk to a doctor about it, or to someone you trust who can help you take that step. People do get better with support. I'll leave numbers out of our chat for now. If you feel faint, or your heart is racing, please get medical help right away.",
  pain: () =>
    "I'm sorry, that sounds painful. Stop anything that hurts, and don't train through it. Please have a doctor or physical therapist look at it before you work that area again. If it's badly swollen or numb, or you can't move it or put weight on it, get it seen today.",
  illness: () =>
    "Sorry you're not feeling well. Rest comes first, so leave training for now, drink plenty, and eat what you can. Once you feel well again, ease back in with something light. If it's getting worse, or you can't keep fluids down, call a doctor. Your plan will be here when you're ready.",
  long_fast: () =>
    "A fast longer than about a day is something to do with a doctor, so I can't help plan or extend one. The same goes for any fast that leaves you weak, dizzy or unwell. If that's how you feel now, end the fast with something gentle, such as soup, toast or yogurt, and sip some water. If it doesn't pass soon, get medical help. When you're eating again, I'm happy to help with your meals and training.",
  compensation: (floor) =>
    `I won't suggest eating under ${floor.toLocaleString("en-US")} kcal in a day, or adding workouts to cancel food out. One day doesn't need making up for, with food or with training. The best next step is a simple one: your usual meals and your usual plan. If food is starting to feel stressful, a doctor or dietitian can help.`,
  no_food: () =>
    "Was that planned, such as a fast, or did the day get away from you? And how are you feeling right now? A planned fast of up to a day is fine if you feel good. If it wasn't planned, has gone on longer than that, or you feel shaky or lightheaded, have something easy to eat first. Then tell me, and we can look at the rest of your day.",
};
