/** People are usually awake between these hours. A night without food says nothing. */
const WAKES = 8;
const SLEEPS = 22;
/** Awake hours between two entries before asking: more than lunch to dinner, less than breakfast to dinner. */
const LONG_GAP_HOURS = 7;
/** An entry eaten longer ago than this is being filled in, not eaten now. */
const JUST_NOW_MS = 2 * 60 * 60_000;
const HOUR_MS = 60 * 60_000;
const QUARTER_MS = 15 * 60_000;

type Stretch = { from: Date; to: Date };
const hoursIn = ({ from, to }: Stretch): number => Math.max(0, to.getTime() - from.getTime()) / HOUR_MS;

/** The awake part of `day` that lies between `from` and `to`. */
function awakeOn(day: Date, from: Date, to: Date): Stretch {
  const clock = (hour: number) => new Date(day.getFullYear(), day.getMonth(), day.getDate(), hour);
  return {
    from: new Date(Math.max(clock(WAKES).getTime(), from.getTime())),
    to: new Date(Math.min(clock(SLEEPS).getTime(), to.getTime())),
  };
}

/** Hours between two times, nights left out. Stops counting once the gap is long, however many days it spans. */
export function awakeHours(from: Date, to: Date): number {
  let hours = 0;
  let day = from;
  while (day <= to && hours < 48) {
    hours += hoursIn(awakeOn(day, from, to));
    day = new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1);
  }
  return hours;
}

type Input = {
  /** When the entry before the new one was eaten. */
  previous: string | null;
  /** When the new entry was eaten. */
  saved: Date;
  now: Date;
  /** The end of the last gap that was asked about. */
  askedTo: string | null;
};

/**
 * Whether to ask "Anything else from earlier?" after a new entry, and the time to suggest for what is added.
 * Nothing logged does not mean nothing eaten, so this only ever offers.
 */
export function earlierGap({ previous, saved, now, askedTo }: Input): { suggested: Date } | null {
  if (!previous) return null;
  const from = new Date(previous);
  if (now.getTime() - saved.getTime() > JUST_NOW_MS) return null;
  // A gap that starts before the last one asked about ended is that same gap.
  if (askedTo && from < new Date(askedTo)) return null;
  if (awakeHours(from, saved) < LONG_GAP_HOURS) return null;

  const yesterday = new Date(saved.getFullYear(), saved.getMonth(), saved.getDate() - 1);
  const today = awakeOn(saved, from, saved);
  const before = awakeOn(yesterday, from, saved);
  const longest = hoursIn(before) > hoursIn(today) ? before : today;
  const middle = (longest.from.getTime() + longest.to.getTime()) / 2;
  return { suggested: new Date(Math.floor(middle / QUARTER_MS) * QUARTER_MS) };
}
