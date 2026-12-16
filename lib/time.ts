// Calendar-day helpers for the daily cap. The day is the user's own local day (DECISIONS.md #1).

export function isValidTimeZone(tz: unknown): tz is string {
  if (typeof tz !== "string" || !tz || tz.length > 64) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

function parts(date: Date, tz: string) {
  const f = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  });
  const o: Record<string, number> = {};
  for (const p of f.formatToParts(date)) if (p.type !== "literal") o[p.type] = Number(p.value);
  return o as { year: number; month: number; day: number; hour: number; minute: number; second: number };
}

/** YYYY-MM-DD of `date` in time zone `tz`. */
export function dayKey(date: Date, tz: string) {
  const p = parts(date, tz);
  return `${p.year}-${String(p.month).padStart(2, "0")}-${String(p.day).padStart(2, "0")}`;
}

/** The instant of the next local midnight in `tz` after `date`. */
export function nextLocalMidnight(date: Date, tz: string): Date {
  const p = parts(date, tz);
  // Offset of tz from UTC at `date`, in ms
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  const offset = asUtc - Math.floor(date.getTime() / 1000) * 1000;
  const midnightLocalAsUtc = Date.UTC(p.year, p.month - 1, p.day + 1, 0, 0, 0);
  let guess = new Date(midnightLocalAsUtc - offset);
  // Correct for a DST change between now and midnight
  const g = parts(guess, tz);
  if (g.hour !== 0) {
    const asUtc2 = Date.UTC(g.year, g.month - 1, g.day, g.hour, g.minute, g.second);
    const offset2 = asUtc2 - guess.getTime();
    guess = new Date(midnightLocalAsUtc - offset2);
  }
  return guess;
}

type CapItem = { dayKey: string; timezone?: string | null };

/** Still the same local day where this interview was started? */
const ownDayRunning = (i: CapItem, now: Date) => isValidTimeZone(i.timezone) && dayKey(now, i.timezone) === i.dayKey;

/**
 * Does an interview use one of today's slots? The browser reports the time zone, so it can't be trusted alone:
 * an interview also counts until midnight in the zone it was started in. Otherwise switching zones
 * to one where it's already tomorrow (or still yesterday) would unlock more interviews.
 */
export function countsTowardToday(i: CapItem, tz: string, now: Date): boolean {
  return i.dayKey === dayKey(now, tz) || ownDayRunning(i, now);
}

/** When every counted interview has stopped counting. Local midnight, unless the time zone changed since. */
export function capResetAt(counted: CapItem[], tz: string, now: Date): Date {
  let at = nextLocalMidnight(now, tz).getTime();
  for (const i of counted) if (ownDayRunning(i, now)) at = Math.max(at, nextLocalMidnight(now, i.timezone as string).getTime());
  return new Date(at);
}
