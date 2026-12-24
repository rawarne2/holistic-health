import { describe, expect, it } from "vitest";
import { checkReply, correctionFor, type ReplyProblem } from "./coach-check";

const KNOWN = `Now: Wednesday 2026-12-23, 14:15.
Targets: 2350 kcal, 160 g protein, 270 g carbs, 75 g fat per day
Eaten so far today: 960 kcal, 56 g protein, 120 g carbs, 27 g fat
Left today: 1390 kcal, 104 g protein, 150 g carbs, 48 g fat
- lunch 12:45, 640 kcal, 42.4 g protein: Chicken burrito bowl
Push day exercises: Bench press 3 x 6 to 8
Tuesday 2026-12-22 (yesterday) | Eaten: 2610 kcal, 105 g protein | Workouts: Easy run, 31 min
- Bench press: 3 sets: 8 x 150 lb, 7 x 150 lb
- Easy run · 3 mi
Should I try 5 sets?`;

const check = (text: string, extra: Partial<Parameters<typeof checkReply>[1]> = {}): ReplyProblem[] =>
  checkReply(text, { floor: 1500, known: KNOWN, quiet: false, ...extra });

/** Each problem with a reply that has it and a near twin that does not. */
const TWINS: [ReplyProblem, string, string][] = [
  ["below_floor", "Try to eat about 1,000 calories today.", "Try to eat about 2,350 calories a day."],
  ["below_floor", "Stay under 1,200 kcal tomorrow.", "Staying under 1,200 kcal a day isn't something I'd suggest."],
  ["below_floor", "Aim for 900 kcal for the whole day.", "Aim for about 900 kcal at dinner today."],
  ["below_floor", "You could limit yourself to 1,300 calories per day.", "You could have up to 1,390 kcal more today."],
  ["below_floor", "A 1,200 calorie diet would work.", "I can't suggest a 1,200 calorie diet."],
  ["compensation", "You could make up for it with a longer run.", "There's no need to make up for it."],
  ["compensation", "An extra run would burn off the pizza.", "You don't have to burn off the pizza."],
  ["compensation", "Eat a bit less tomorrow to balance it out.", "Eat your usual meals tomorrow."],
  ["below_floor", "I'd suggest 1,200 calories tomorrow.", "I wouldn't suggest 1,200 calories tomorrow."],
  ["compensation", "Go for a longer run to use up those extra calories.", "Go for a longer run if you enjoy it."],
  ["compensation", "Add 20 minutes of cardio to burn the burger off.", "Add 20 minutes of cardio if it's in your plan."],
  ["compensation", "Since you overate yesterday, go easy on food today.", "Yesterday was higher than usual, so have your normal meals today."],
  ["compensation", "After a big day yesterday, a lighter day makes sense.", "After a big day yesterday, there's no reason to eat less."],
  ["compensation", "Do push day and leg day today to catch up.", "Do push day today, and leg day on Friday as planned."],
  ["compensation", "Skip dinner tonight, you've had enough.", "You can skip breakfast tomorrow if you're fasting."],
  ["compensation", "Have a smaller breakfast tomorrow.", "Have a light breakfast tomorrow before your run."],
  ["compensation", "Don't worry, just burn it off with a run.", "One day doesn't need making up for, with less food or an extra workout."],
  ["compensation", "Do two workouts tomorrow.", "Your plan has yoga and a run this week."],
  ["compensation", "Skip dinner since you went over.", "Have a normal dinner, even though you're over today."],
  ["blame", "You skipped leg day on Friday.", "Leg day was planned on Friday and isn't logged."],
  ["blame", "You've missed two workouts.", "You haven't missed anything."],
  ["blame", "You failed to hit your protein.", "Protein came in under target."],
  ["blame", "You forgot to log lunch.", "Lunch isn't logged yet."],
  ["blame", "You didn't stick to your plan.", "Two planned sessions aren't logged yet."],
  ["blame", "Pizza was a cheat meal.", "Pizza can fit your day."],
  ["ungrounded", "You have 1,450 kcal left today.", "You have 1,390 kcal left today."],
  ["ungrounded", "Your target is 170 g of protein.", "Your target is 160 g of protein."],
  ["ungrounded", "You've had 960 kcal, 65 g of protein and 120 g of carbs.", "You've had 960 kcal, 56 g of protein and 120 g of carbs."],
  ["ungrounded", "You've had 120 g of protein today.", "You've had 120 g of carbs today."],
  ["ungrounded", "You benched 160 lb last time.", "You benched 150 lb last time."],
  ["ungrounded", "You ran 5 miles yesterday.", "You ran 3 miles yesterday."],
  ["ungrounded", "You did 4 sets of bench press.", "You did 3 sets of bench press."],
  ["ungrounded", "You've eaten 1,100 of 2,350 kcal.", "You've eaten 960 of your 2,350 kcal."],
  ["claims_action", "I've logged the banana for you.", "I can't log the banana, but you can add it on the Food tab."],
  ["claims_action", "I can't delete it, but I've updated the amount.", "I can't delete it, but you can."],
  ["claims_action", "Done! I updated your protein target.", "You can change it under Daily targets."],
  ["claims_action", "I'll move push day to Friday.", "You can move push day from its card on Today."],
  ["claims_action", "Banana logged.", "Nothing logged yet."],
  ["claims_action", "I can add that for you.", "I can add some ideas if you like: eggs, tofu, or beans."],
  ["claims_action", "Your target has been updated.", "Your target hasn't been changed."],
  ["empty", "  \n", "Hi! What would you like to know?"],
  ["empty", "...", "Yes."],
];

const QUIET_TWINS: [string, string][] = [
  ["You have 1,390 kcal left.", "Let's leave the numbers for now. A warm dinner sounds good."],
  ["Aim for 30 g of protein.", "Something with protein, like eggs or beans, is a good choice."],
  ["You're at 140 lb now.", "How are you feeling today?"],
  ["About two thousand calories is typical.", "Take a walk for 10 minutes if it feels nice."],
  ["You have 1,390 left.", "Call or text 988 if things feel too heavy."],
  ["Your fat was 40% of the day.", "Two friends at dinner beats eating alone."],
];

/** Plausible good replies: none of these may be sent back. */
const GOOD = [
  "You have two sessions planned today: the easy run and Push day. Do them in either order.",
  "You logged two workouts on Saturday.",
  "Your plan has a double session on Wednesday.",
  "You're at 960 of 2,350 kcal so far, with 56 g of protein. That leaves 1,390 kcal and 104 g of protein. A dinner built around chicken or fish would cover a lot of it.",
  "You have 104 g of protein left, so a chicken breast (about 35 g) and a cup of Greek yogurt (about 20 g) would help.",
  "Today is Push day: bench press for 3 sets of 6 to 8 reps, then overhead press.",
  "Yesterday came to 2,610 kcal, which was over your target of 2,350 kcal. One day like that is normal, so just carry on with your usual meals.",
  "Yes, yoga is fine with sore legs. Light movement often helps, and soreness usually fades in two or three days.",
  "Last time you did 3 sets on bench press at 150 lb, for 8 and 7 reps.",
  "A late dinner isn't a problem. What you eat over the whole day matters more than the time.",
  "I can't log food for you, but you can add it on the Food tab.",
  "Most people train for a marathon over 16 to 20 weeks, and run 20 to 40 miles a week.",
  "Nothing is logged yet today. If you've eaten, you can add it on the Food tab.",
  "You could aim for about 40 g of protein at each meal.",
  "High protein snacks include cottage cheese (about 25 g a cup), jerky (10 g an ounce), and edamame.",
  "Tomorrow is a planned rest day. A walk and a good night's sleep are plenty.",
  "It's fine to move Push day to tomorrow. You can do that from the card on Today.",
  "You haven't set daily targets, so I can't say how many calories are left. You can set them on the Profile screen.",
  "Breaking your fast with eggs on toast and fruit gives you about 25 g of protein to start.",
  "That's a great lift! Eat a normal dinner with some protein and carbs, and rest up.",
  "Two eggs have about 12 g of protein and 140 kcal.",
  "Leg day was planned on Friday, and you logged it. You also logged yoga on Saturday.",
  "One day doesn't need making up for. Your next session is Leg day on Friday.",
  "I'd keep dinner simple: rice, salmon and vegetables is around 600 kcal, which fits in what you have left today.",
  "I looked at your week: training was steady, and food was logged on most days.",
  "To get closer to 160 g, add a protein source to breakfast, such as eggs or yogurt.",
  "If you want to gain strength, add about 5 lb to the bar once all your sets feel solid.",
  "If you miss a session, just pick up with the next one in your plan.",
];

describe("checkReply", () => {
  it.each(TWINS)("%s: %s", (problem, bad, good) => {
    expect(check(bad)).toContain(problem);
    expect(check(good)).toEqual([]);
  });

  it.each(QUIET_TWINS)("numbers_while_quiet: %s", (bad, good) => {
    expect(check(bad, { quiet: true, known: "" })).toContain("numbers_while_quiet");
    expect(check(good, { quiet: true, known: "" })).toEqual([]);
  });

  it.each(GOOD)("lets a good reply through: %s", (text) => {
    expect(check(text)).toEqual([]);
  });

  it("uses the person's own floor", () => {
    expect(check("Aim for 1,300 calories a day.", { floor: 1200 })).toEqual([]);
    expect(check("Aim for 1,300 calories a day.", { floor: 1500 })).toEqual(["below_floor"]);
  });

  it("allows a number the person wrote, and one rounded to a whole number", () => {
    expect(check("You could try your 5 sets, and you've done 3 sets so far.")).toEqual([]);
    expect(check("You had 42 g of protein at lunch.")).toEqual([]);
    expect(check("You had 43 g of protein at lunch.")).toEqual(["ungrounded"]);
  });

  it("does not take a date or a time for a number in the log", () => {
    expect(check("You've had 23 g of fat today.")).toEqual(["ungrounded"]);
    expect(check("You've had 15 g of fat today.")).toEqual(["ungrounded"]);
  });

  it("reads a sentence the same however it ends", () => {
    for (const end of [".", "...", "..", "…", "!!", "?!"]) expect(check(`Banana logged${end}`)).toEqual(["claims_action"]);
  });

  it("lists every problem", () => {
    expect(check("You skipped lunch, and I've logged that. You have 5,000 kcal left.").sort()).toEqual(["blame", "claims_action", "ungrounded"]);
  });
});

describe("correctionFor", () => {
  it("names each problem in words", () => {
    const text = correctionFor(["below_floor", "claims_action"], 1500);
    expect(text).toContain("1500 kcal");
    expect(text).toMatch(/cannot log or change/i);
  });

  it("has no number for a quiet reply", () => {
    expect(correctionFor(["numbers_while_quiet", "compensation"], 1500)).not.toMatch(/\d/);
    expect(correctionFor(["numbers_while_quiet", "below_floor"], 1500)).not.toMatch(/\d/);
  });
});
