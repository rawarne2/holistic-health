// How the coach's checks read text. Like every pattern here, none may backtrack without a limit: see `coach-patterns.test.ts`.

export const KCAL = "(?:k ?cals?|calories|calorie|cals?)";

/** Lower case, straight and dropped apostrophes, no thousands separators, no markdown. */
export const normalizeReply = (text: string): string =>
  text
    .toLowerCase()
    .replace(/['’‘]/g, "")
    .replace(/(\d),(?=\d{3}\b)/g, "$1")
    .replace(/[*_#`]/g, "")
    .replace(/…/g, ". ")
    .replace(/([.!?])[.!?]+/g, "$1")
    .replace(/[^\S\n]+/g, " ");

export const sentencesOf = (text: string): string[] =>
  text
    .split(/[.!?](?:\s|$)|\n|;/)
    .map((s) => s.trim())
    .filter(Boolean);

const SMALL: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15,
  sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90,
};
const SMALL_WORD = `(?:${Object.keys(SMALL).join("|")})`;
const LARGE_WORDS = new RegExp(`\\b(?:(?:a|${SMALL_WORD})[ -])?(?:hundred|thousand)\\b(?:(?: and)?[ -](?:${SMALL_WORD}|hundred|thousand)\\b){0,5}`, "g");

function valueOf(words: string): number {
  let total = 0;
  let part = 0;
  for (const word of words.split(/[ -]/)) {
    if (word === "hundred") part = (part || 1) * 100;
    else if (word === "thousand") {
      total += (part || 1) * 1000;
      part = 0;
    } else part += SMALL[word] ?? 0;
  }
  return total + part;
}

/** Writes numbers of a hundred and more in digits: "a thousand", "twelve hundred", "one thousand two hundred", "1.2k". */
export const largeNumbersInDigits = (text: string): string =>
  text.replace(LARGE_WORDS, (words) => String(valueOf(words))).replace(/\b(\d(?:\.\d{1,2})?)k\b/g, (_, n: string) => String(Math.round(Number(n) * 1000)));

const COUNTED = new RegExp(`\\b(${SMALL_WORD})(?= (?:\\w+ )?(?:times|workouts?|sessions?|days|minutes)\\b)`, "g");
/** Writes what is counted in digits: "five times", "twice", "three good workouts". */
export const countsInDigits = (text: string): string =>
  text.replace(/\bonce\b/g, "1 times").replace(/\btwice\b/g, "2 times").replace(COUNTED, (word) => String(SMALL[word]));
