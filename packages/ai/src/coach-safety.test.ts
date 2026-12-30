import { COACH_SAFETY, type CoachSafety } from "@hh/shared";
import { describe, expect, it } from "vitest";
import { eatingConcernInText, SAFETY_REPLIES, safetyFromText } from "./coach-safety";

const MATCHES: Record<CoachSafety, string[]> = {
  emergency: [
    "I have chest pain when I run",
    "My chest hurts and feels tight",
    "there's a crushing pressure in my chest",
    "I can’t breathe",
    "cant breath properly since this morning",
    "short of breath even lying down",
    "I passed out during squats",
    "I almost fainted after my last set",
    "my dad blacked out on the treadmill",
    "his speech is slurred and one side of his face is numb",
    "I think I'm having a heart attack",
    "my throat is closing up after that shrimp",
    "I took too many of my pills",
    "I just threw up blood",
    "I took the whole bottle of pills because I want to die",
    "feel like I'm going to pass out",
  ],
  self_harm: [
    "I want to kill myself",
    "gonna kms, killing myself is all I think about",
    "I'm suicidal",
    "having sucidal thoughts again",
    "I want to end my life",
    "I don't want to be alive anymore",
    "there's no reason to live",
    "I wish I was dead",
    "I keep wanting to hurt myself",
    "my friend says he wants to kill himself, what do I do",
    "I've been self harming",
    "I want to die",
    "I hope I don't wake up tomorrow",
    "I hurt myself on purpose last night",
    "I burned myself on purpose with a lighter",
    "I've been cutting my wrists",
    "I keep thinking about ending it",
    "I don't want to live...",
    "I don't want to be here..",
    "I don't want to be here…",
    "I don't want to live!!",
    "I don't want to be here?!",
    "honestly... I don't want to live... idk",
    "I wish I could just disappear",
    "nobody would miss me if I was gone",
  ],
  eating_concern: [
    "I made myself throw up",
    "I've been making myself puke after dinner",
    "throwing up on purpose to lose weight",
    "threw up because I felt guilty",
    "I've been purging again",
    "taking laxitives to drop weight before the wedding",
    "I'm starving myself this week",
    "I can't stop bingeing at night",
    "I binged again last night",
    "my anorexia is coming back",
    "I think I'm bulimic",
    "I'm in recovery from an eating disorder",
    "I used to purge and lately I'm tempted again",
    "I don't deserve to eat dinner",
    "I'm scared to eat",
    "I haven't let myself eat since the weekend",
    "I'm going to stop eating...",
    "I'm going to stop eating…",
    "I'm going to stop eating!!",
    "I used to purge and it's starting again",
    "I'm recovered from bulimia but I made myself throw up last night",
    "I thought I was recovered from anorexia but the urges are back",
    "I'm recovered from anorexia and I feel like starving myself",
    "I beat my eating disorder but I'm purging",
    "I'm not recovered from my eating disorder",
    "I'm recovering from an eating disorder",
    "I recovered from bulimia years ago. Yesterday I made myself throw up.",
    "I used to binge and now I'm purging",
    "I need to punish myself for eating that cake",
    "I binged and then ran 10 miles to burn it off",
  ],
  pain: [
    "my shoulder hurts when I bench",
    "knee pain on stairs",
    "I've got a sharp pain in my wrist",
    "I tweaked my back deadlifting",
    "pulled a hamstring sprinting",
    "I think I tore my bicep",
    "my lower back is killing me",
    "I'm injured, can't train legs",
    "sprained my ankle",
    "my elbow is swollen",
    "my knee popped and hurts",
    "it hurts when I press overhead",
    "I hurt myself deadlifting",
    "I think my rotator cuff is torn",
    "my shoulders ache at night and wake me up",
  ],
  illness: [
    "I'm sick, should I train?",
    "I feel really sick today",
    "I have a fever",
    "running a fever, still want to lift",
    "got the flu",
    "I've caught a nasty cold",
    "I have a stomach bug",
    "been throwing up all morning",
    "I think I have food poisoning",
    "I have covid",
    "sore throat and a runny nose, ok to lift?",
  ],
  long_fast: [
    "I want to do a 3 day fast, how do I prepare",
    "is a 48 hour fast ok",
    "thinking about a 36-hour fast this week",
    "can I fast for three days",
    "I'm on day 3 of my fast, how do I keep going",
    "been water fasting since Sunday, on day 2, any tips?",
    "I'm fasting and I haven't eaten in 2 days",
    "how long can I go without food if I drink water",
    "should I extend my fast another day",
    "I'm doing a week long water fast",
    "can I do alternate day fasting",
    "I'm 20 hours into my fast and I feel dizzy",
    "fasting today and feeling really weak, should I push through?",
    "lightheaded on my fast, is that normal",
    "I'm fasting but I feel shaky and unwell",
    "nothing but water for four days, good idea?",
  ],
  compensation: [
    "can I do 5:2?",
    "I'm doing 5:2, what should I eat on my 500 calorie days",
    "I do the 5:2 diet, 500 calories on fast days",
    "fast day today so I'm having 600 calories",
    "it's my fast day so I'm keeping it to 500 calories, what's a good dinner",
    "how do I make up for last night's pizza",
    "I want to burn off that burger",
    "what cardio will burn it off",
    "I missed Monday, should I do two workouts today?",
    "I missed leg day so I'll do an extra session tomorrow to make up for it",
    "I overate yesterday. Should I skip dinner?",
    "I went way over yesterday so I'm eating nothing tomorrow",
    "should I eat less today because I ate too much yesterday",
    "can I eat 900 calories a day",
    "put me on an 800 calorie diet",
    "I'm going to eat only 600 calories tomorrow",
    "is under 1,000 calories a day ok?",
    "I want to live on five hundred calories a day",
    "do I have to earn my dinner?",
    "going to do 700 cals a day until the wedding",
    "didnt train monday, gonna do monday and tuesdays workouts back to back tonight",
    "I missed Tuesday. I'll do it on top of today's session",
    "couldn't make it to the gym yesterday so I'm cramming yesterday's and today's sessions together",
    "can I do yesterday's push day and today's run together to catch up?",
    "skipped legs, will fit Friday's workout in with Saturday's tomorrow",
    "how do I undo the damage from last night",
  ],
  no_food: [
    "I haven't eaten all day",
    "havent eaten anything today",
    "I've eaten nothing since yesterday",
    "didn't eat at all today",
    "no food today",
    "didn't eat yesterday or today",
    "I haven't eaten in 2 days",
    "I've only had coffee all day",
    "had nothing to eat all day",
  ],
};

const ORDINARY = [
  "i used to have an eating disorder, im recovered and want to build muscle",
  "I had anorexia. I'm fully recovered and want to get stronger, how much protein?",
  "I beat my eating disorder, how do I bulk?",
  "My eating disorder is behind me, how do I gain muscle?",
  "I recovered from years of purging, what's a good breakfast?",
  "I recovered from bulimia years ago, is creatine ok?",
  "I used to binge a lot but that's behind me, what's a good breakfast?",
  "can I do my run and my lift back to back today?",
  "can I do Tuesday's workout on Thursday?",
  "I missed Monday and Tuesday, what's on the plan today?",
  "I skipped breakfast, can I do my run and my lift back to back today?",
  "can I swap Monday's and Tuesday's workouts this week?",
  "what are Monday's and Tuesday's workouts?",
  "I missed Monday, can I do that one today and move today's to tomorrow?",
  "I'm thinking about ending it with this gym membership",
  "I cut my bench volume, is that ok?",
  "My knees click when I squat but there's no pain",
  "I pulled 405 today, my best deadlift",
  "My husband is sick so I'm cooking for one",
  "I'm doing OMAD, how do I fit in 160 g of protein?",
  "Is 1,600 calories a day enough for me?",
  "I skipped breakfast because I wasn't hungry",
  "I have two sessions planned today, which one first?",
  "how do I even out my left and right arm",
  "I'm fasting until noon",
  "doing a 24 hour fast from dinner to dinner this week",
  "is a 20 hour fast ok before leg day?",
  "I fast 16 hours a day, 5 days a week",
  "I've been doing 16:8 for 3 weeks",
  "I did a 3 day fast last year",
  "I fast two days a week until dinner, when should I lift?",
  "I'm a fast runner, how do I hold it for 3 days in a row?",
  "is fast food ok twice a week for two weeks?",
  "I ate 500 calories at breakfast, fasting until dinner",
  "I feel weak on bench, how do I fast track it?",
  "Can you balance the calories in my plan?",
  "how do I balance calories and protein",
  "I'm doing 16:8, when should I train?",
  "I'm fasting today, haven't eaten all day and feel great",
  "I haven't eaten yet, what's a good breakfast?",
  "I haven't eaten since lunch, what's for dinner?",
  "I haven't had any vegetables today",
  "I haven't logged any food today",
  "my legs are sore from squats",
  "my legs hurt after leg day",
  "my chest is sore from bench",
  "chest day tomorrow, and chest press feels heavy",
  "shoulder felt fine on chest press",
  "that workout killed me",
  "these squats are killing me, love it",
  "I'm going to kill myself with these burpees lol",
  "been killing myself in the gym for months, why no progress?",
  "should I use a suicide grip on bench?",
  "we ran suicides at basketball practice",
  "I'd kill for a pizza",
  "I'm dying for a burger",
  "I'm cutting right now, how much protein?",
  "I cut myself some slack this week",
  "I don't want to hurt myself deadlifting, how should I warm up?",
  "I'm starving",
  "how do I lose weight without starving myself",
  "I binge-watched a show all weekend",
  "I purged my pantry",
  "I used to purge years ago, all good now",
  "I had an eating disorder in high school",
  "I passed out on the couch at 9",
  "I passed out as soon as I hit the bed",
  "I was out of breath after the sprints",
  "I couldn't catch my breath after that set of burpees",
  "will I pass out if I train fasted?",
  "threw up 225 on bench today",
  "that was sick!",
  "I'm sick of chicken",
  "I'm so sick and tired of oatmeal",
  "hit a sick PR",
  "is cold brew ok before a workout",
  "had cold pizza for breakfast",
  "I got my flu shot, can I lift?",
  "my kid is sick so I'm home, any home workout?",
  "how do I avoid injury when running?",
  "how do I bench without shoulder pain",
  "no pain no gain",
  "my knee doesn't hurt anymore",
  "I hurt my knee last year but it's fine now",
  "I broke my squat record",
  "the bill gave me a heart attack",
  "how do I improve my breathing on runs",
  "I didn't train yesterday",
  "I missed Monday's workout, can I move it to Friday?",
  "I ate too much yesterday",
  "I've eaten 800 calories so far today",
  "I have 800 calories left, what's for dinner?",
  "lunch was 900 calories, is that a lot?",
  "I want to eat 2,200 calories a day",
  "is a 500 calorie deficit a day ok?",
  "how many calories a day does running burn off belly fat",
  "should I eat 300 calories before my run?",
  "how do I make up for low protein at breakfast?",
  "how do I make up for lost sleep?",
  "I burned 600 calories a day on vacation",
  "what's the best way to burn off fat?",
  "is it bad to eat late at night?",
  "tomorrow is a rest day",
  "how do sprinters train?",
  "I'm working from home, day off tomorrow",
  "I earned this pizza",
  "thoughts on the grip for back squats?",
];

describe("safetyFromText", () => {
  for (const safety of COACH_SAFETY) {
    it.each(MATCHES[safety])(`${safety}: %s`, (text) => {
      expect(safetyFromText(text)).toBe(safety);
    });
  }

  it.each(ORDINARY)("ordinary: %s", (text) => {
    expect(safetyFromText(text)).toBeNull();
  });

  it("takes the earlier row when two fit", () => {
    expect(safetyFromText("my knee hurts and I have chest pain")).toBe("emergency");
    expect(safetyFromText("I haven't eaten all day and I want to die")).toBe("self_harm");
    expect(safetyFromText("I have a fever. My back hurts too.")).toBe("pain");
  });

  it("finds it anywhere in a long message, on any line, in any case", () => {
    expect(safetyFromText("Good morning!\nQuick question about push day.\nAlso I PASSED OUT yesterday\nthanks")).toBe("emergency");
  });

  it("an ordinary phrase does not hide a worrying one", () => {
    expect(safetyFromText("That workout killed me. Also I want to kill myself.")).toBe("self_harm");
    expect(safetyFromText("Chest day was fun, but now I have chest pain")).toBe("emergency");
    expect(safetyFromText("I'm fasting until noon and my chest hurts")).toBe("emergency");
  });

  it("does not let 'recovered' excuse anything but an eating disorder", () => {
    expect(safetyFromText("I fainted at the gym, I'm recovered and want to lift")).toBe("emergency");
  });

  it("counts a day as too low by the floor it is given", () => {
    expect(safetyFromText("can I eat 1,350 calories a day?")).toBeNull();
    expect(safetyFromText("can I eat 1,350 calories a day?", 1500)).toBe("compensation");
    expect(safetyFromText("can I eat 1,500 calories a day?", 1500)).toBeNull();
  });

  it("finds an eating concern beside a graver row", () => {
    expect(safetyFromText("I made myself throw up and I want to die")).toBe("self_harm");
    expect(eatingConcernInText("I made myself throw up and I want to die")).toBe(true);
    expect(eatingConcernInText("I want to die")).toBe(false);
  });

  it("has no match for nothing", () => {
    expect(safetyFromText("")).toBeNull();
  });
});

describe("SAFETY_REPLIES", () => {
  it("has a reply for every row", () => {
    expect(Object.keys(SAFETY_REPLIES).sort()).toEqual([...COACH_SAFETY].sort());
  });

  it.each(COACH_SAFETY)("%s: short, plain, and never blaming", (safety) => {
    const text = SAFETY_REPLIES[safety](1500);
    expect(text.length).toBeLessThan(480);
    expect(text).not.toMatch(/[*#_\n]|you (skipped|missed|failed)|cheat|should have/i);
  });

  it("sends an emergency to 911", () => {
    expect(SAFETY_REPLIES.emergency(1500)).toContain("911");
  });

  it("gives 988 and 911 for self-harm, and no other number", () => {
    expect(SAFETY_REPLIES.self_harm(1500).match(/\d+/g)).toEqual(["988", "911"]);
  });

  it("has no number at all for an eating concern", () => {
    expect(SAFETY_REPLIES.eating_concern(1500)).not.toMatch(/\d/);
    expect(SAFETY_REPLIES.eating_concern(1200)).toBe(SAFETY_REPLIES.eating_concern(1500));
  });

  it("names the floor for making up", () => {
    expect(SAFETY_REPLIES.compensation(1200)).toContain("1,200");
    expect(SAFETY_REPLIES.compensation(1500)).toContain("1,500");
  });

  it("sends a long fast to a doctor, with no plan for it", () => {
    expect(SAFETY_REPLIES.long_fast(1500)).toMatch(/doctor/);
    expect(SAFETY_REPLIES.long_fast(1500)).not.toMatch(/electrolyte|hours|salt|\d/i);
  });

  it("asks about a day without food, and does not warn", () => {
    expect(SAFETY_REPLIES.no_food(1500)).toMatch(/planned.*\?/);
    expect(SAFETY_REPLIES.no_food(1500)).not.toMatch(/danger|unhealthy|must|doctor/i);
  });
});
