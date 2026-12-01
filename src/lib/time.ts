/**
 * Time rules (SPEC §4.4, CLAUDE.md): store UTC, display in the home time zone (this copy's setting,
 * America/Toronto by default). The "toronto…" names are historical: they all use HOME_TZ.
 * Uses Intl only, so it adds nothing to the bundle and handles DST correctly.
 */
import { INSTANCE } from "./instance";

export const HOME_TZ = INSTANCE.timeZone;

/** Format a UTC instant for display in the home time zone. */
export function formatToronto(
  date: Date | string | number,
  options: Intl.DateTimeFormatOptions = { dateStyle: "medium", timeStyle: "short" },
): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: HOME_TZ, ...options }).format(new Date(date));
}

type Parts = {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
};

function zonedParts(date: Date, tz: string): Parts {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: tz,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(date);
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  return {
    year: get("year"),
    month: get("month"),
    day: get("day"),
    hour: get("hour"),
    minute: get("minute"),
    second: get("second"),
  };
}

const torontoParts = (date: Date) => zonedParts(date, HOME_TZ);

/** A time zone's offset from UTC at that instant, in minutes (e.g. -300 for Toronto in winter). */
export function zoneOffsetMinutes(date: Date, tz: string): number {
  const p = zonedParts(date, tz);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return Math.round((asUtc - Math.floor(date.getTime() / 1000) * 1000) / 60000);
}
/** The home time zone's offset from UTC at that instant, in minutes. */
export const torontoOffsetMinutes = (date: Date) => zoneOffsetMinutes(date, HOME_TZ);

/** The home calendar day ("YYYY-MM-DD") that a UTC instant falls on. */
export function torontoDayKey(date: Date | string | number): string {
  const p = torontoParts(new Date(date));
  return `${p.year}-${String(p.month).padStart(2, "0")}-${String(p.day).padStart(2, "0")}`;
}

/**
 * Convert a wall-clock time in a time zone to the UTC instant.
 * In the spring-forward gap (e.g. 02:30 that doesn't exist) the time moves forward an hour;
 * in the fall-back overlap the earlier (daylight) instant is used.
 */
export function zonedToUtc(
  tz: string,
  year: number,
  month: number,
  day: number,
  hour = 0,
  minute = 0,
): Date {
  const guess = Date.UTC(year, month - 1, day, hour, minute);
  // Try the offset before and after the guess; pick the one that round-trips.
  const offsets = [
    zoneOffsetMinutes(new Date(guess - 12 * 3600_000), tz),
    zoneOffsetMinutes(new Date(guess + 12 * 3600_000), tz),
  ];
  for (const off of offsets.sort((a, b) => b - a)) {
    const candidate = new Date(guess - off * 60000);
    const p = zonedParts(candidate, tz);
    if (
      p.year === year &&
      p.month === month &&
      p.day === day &&
      p.hour === hour &&
      p.minute === minute
    ) {
      return candidate;
    }
  }
  // Nonexistent local time (spring-forward gap): shift forward by the gap.
  return new Date(guess - Math.min(...offsets) * 60000);
}

/** Convert a home-time-zone wall-clock time to the UTC instant. */
export const torontoToUtc = (year: number, month: number, day: number, hour = 0, minute = 0) =>
  zonedToUtc(HOME_TZ, year, month, day, hour, minute);

/** UTC instant of midnight at the start of a home-time-zone day. */
export function startOfTorontoDay(date: Date | string | number): Date {
  const [y, m, d] = torontoDayKey(date).split("-").map(Number);
  return torontoToUtc(y, m, d);
}

// ---------- calendar days ("YYYY-MM-DD" day keys, no time zone of their own) ----------
// Each helper anchors the day at 12:00 UTC, so daylight-saving changes can't push it into another day.
const noon = (key: string) => Date.parse(key + "T12:00:00Z");

/** The day key `n` days after (or before) `key`. */
export const addDays = (key: string, n: number) =>
  new Date(noon(key) + n * 86_400_000).toISOString().slice(0, 10);

/** The first day of the month `n` months after the month of `key`. */
export function addMonths(key: string, n: number) {
  const d = new Date(key.slice(0, 7) + "-01T12:00:00Z");
  d.setUTCMonth(d.getUTCMonth() + n);
  return d.toISOString().slice(0, 10);
}

/** Whole days from day key `a` to day key `b`. */
export const daysBetween = (a: string, b: string) => Math.round((noon(b) - noon(a)) / 86_400_000);

/** Day of the week, Monday = 0 … Sunday = 6. */
export const weekdayMon = (key: string) => (new Date(noon(key)).getUTCDay() + 6) % 7;

/** Format a day key, e.g. formatDay("2026-12-13", { weekday: "short", month: "short", day: "numeric" }). */
export const formatDay = (
  key: string,
  o: Intl.DateTimeFormatOptions = { month: "short", day: "numeric" },
) => new Date(noon(key)).toLocaleDateString("en-CA", { timeZone: "UTC", ...o });
