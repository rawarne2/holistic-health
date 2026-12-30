/** The start and end (exclusive) of the local calendar day containing `date`, as ISO strings. */
export function dayRange(date: Date): { start: string; end: string } {
  const start = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const end = new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1);
  return { start: start.toISOString(), end: end.toISOString() };
}

/** A stable key for a local calendar day, e.g. "2026-11-17". */
export function dayKey(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

/**
 * Noon on the local calendar day `days` after `date` (negative steps back).
 * Built from calendar fields, not by adding hours, so a 23- or 25-hour DST day
 * never skips or repeats a day; noon stays clear of the DST hour itself.
 */
export function addDays(date: Date, days: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days, 12);
}

/** Whether two dates fall on the same local calendar day. */
export function isSameDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

export function isToday(date: Date, now: Date = new Date()): boolean {
  return isSameDay(date, now);
}

/** `date`, or noon today if `date` falls on a later day. */
export function clampToToday(date: Date, now: Date = new Date()): Date {
  return dayKey(date) > dayKey(now) ? addDays(now, 0) : date;
}

/**
 * A day by its date, e.g. "Tue, Dec 8" ("Mon, Dec 8, 2025" outside this year), never "Today" or "Yesterday":
 * for sentences such as "Nothing logged on Tue, Dec 8." Always en-US, like `dayTitle`.
 */
export function dayName(date: Date, now: Date = new Date()): string {
  return date.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    ...(date.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }),
  });
}

/**
 * "Today", "Yesterday", else e.g. "Dec 8" ("Dec 8, 2025" outside this year), with `dayLine` above it.
 * Always en-US, like the "Today" and "Yesterday" words around it.
 */
export function dayTitle(date: Date, now: Date = new Date()): string {
  if (isSameDay(date, now)) return 'Today';
  if (isSameDay(date, addDays(now, -1))) return 'Yesterday';
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    ...(date.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }),
  });
}

/** What `dayTitle` leaves out: the full date of today and yesterday, or the weekday of a day titled by its date. */
export function dayLine(date: Date, now: Date = new Date()): string {
  const recent = isSameDay(date, now) || isSameDay(date, addDays(now, -1));
  return date.toLocaleDateString('en-US', { weekday: 'long', ...(recent ? { month: 'long', day: 'numeric' } : {}) });
}

/** Noon on the local day a `dayKey` names, e.g. "2026-12-08". Throws on a malformed or impossible key. */
export function dayFromKey(key: string): Date {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key);
  if (match) {
    const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
    const date = new Date(year, month - 1, day, 12);
    if (date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day) return date;
  }
  throw new Error(`Not a day key: "${key}"`);
}

/**
 * `day`'s calendar date at `now`'s hours and minutes (seconds zeroed): when a meal or workout logged
 * after the fact on that day happened. Built from calendar fields, so a DST change between the two days
 * keeps the wall-clock time; a time the DST change skips comes out an hour later, still on `day`.
 */
export function atClockTime(day: Date, now: Date): Date {
  return new Date(day.getFullYear(), day.getMonth(), day.getDate(), now.getHours(), now.getMinutes());
}

const HOUR_MS = 60 * 60_000;

/**
 * The tray's time when it is dated to a past day (before today began), else null. A tray dated this way
 * (a past day's Add to) must say so wherever it shows, or a later meal would land on that day unnoticed.
 */
export function trayPastDay(eatenAt: string | null, now: Date = new Date()): Date | null {
  if (!eatenAt) return null;
  const at = new Date(eatenAt);
  return at.getTime() < new Date(dayRange(now).start).getTime() ? at : null;
}

/**
 * The time a tray is dated to, for its bar: "Tue, Dec 8", or "today, 1:15 PM". Null while it logs at the current
 * time. Shown wherever the tray is, so a time set for one entry never lands on the next unnoticed.
 */
export function trayWhen(eatenAt: string | null, now: Date = new Date()): string | null {
  if (!eatenAt) return null;
  const pastDay = trayPastDay(eatenAt, now);
  if (pastDay) return dayName(pastDay, now);
  return `today, ${new Date(eatenAt).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}`;
}

/**
 * When a one-hour workout logged after the fact on `day` starts: an hour before `now`'s clock time on that day,
 * but not before the day began, and never so late that the hour would run past `now` (today, or a later day).
 */
export function pastWorkoutStart(day: Date, now: Date = new Date()): Date {
  const dayStart = new Date(dayRange(day).start).getTime();
  const start = Math.max(atClockTime(day, now).getTime() - HOUR_MS, dayStart);
  return new Date(Math.min(start, now.getTime() - HOUR_MS));
}
