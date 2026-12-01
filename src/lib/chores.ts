/**
 * Chores as gauges: no schedules or assignments, just how long until each one needs doing again, based on
 * a rhythm that learns from when you actually do it (the learning is in the database: log_chore()).
 * Pure helpers here (unit-tested); the hook and the log/undo actions are in useChores.ts.
 */
export const CHORE_KEYS = [
  "laundry",
  "dishes",
  "trash",
  "fridge",
  "vacuum",
  "mop",
  "bathroom",
  "sheets",
] as const;
export type ChoreKey = (typeof CHORE_KEYS)[number];

export const CHORES: Record<
  ChoreKey,
  { label: string; short: string; icon: string; done: string }
> = {
  laundry: { short: "Laundry", label: "Laundry", icon: "🧺", done: "Laundry done" },
  dishes: { short: "Dishes", label: "Dishes", icon: "🍽️", done: "Dishes done" },
  trash: { short: "Trash", label: "Trash", icon: "🗑️", done: "Trash taken out" },
  fridge: { short: "Fridge", label: "Fridge clean-out", icon: "🧊", done: "Fridge cleared out" },
  vacuum: { short: "Vacuum", label: "Vacuuming", icon: "🧹", done: "Vacuumed" },
  mop: { short: "Mop", label: "Mopping", icon: "🪣", done: "Mopped" },
  bathroom: { short: "Bathroom", label: "Bathroom", icon: "🚽", done: "Bathroom cleaned" },
  sheets: { short: "Sheets", label: "Bedsheets", icon: "🛏️", done: "Sheets changed" },
};

export interface ChoreGaugeRow {
  household_id: string;
  key: ChoreKey;
  base_days: number;
  interval_days: number;
  last_done_at: string;
  last_done_by: string | null;
  updated_at: string;
}

export interface Gauge {
  key: ChoreKey;
  /** 0 = just done … 1 = due; above 1 when overdue (capped at 1.5) */
  level: number;
  /** what's left, 0..1 (for the ring) */
  left: number;
  /** whole days left (0 = due today or overdue) */
  daysLeft: number;
  /** "5 days", "1 day", "today" */
  text: string;
  due: boolean;
  /** the learned rhythm, in days */
  every: number;
}

const DAY = 86_400_000;

export function gaugeFor(
  row: Pick<ChoreGaugeRow, "key" | "interval_days" | "last_done_at">,
  now: number,
): Gauge {
  const every = Number(row.interval_days);
  const elapsed = Math.max(0, (now - Date.parse(row.last_done_at)) / DAY);
  const level = Math.min(1.5, elapsed / every);
  const remaining = every - elapsed;
  const daysLeft = remaining <= 0 ? 0 : Math.max(0, Math.floor(remaining));
  const due = remaining <= 0.5;
  return {
    key: row.key,
    level,
    left: Math.max(0, 1 - level),
    daysLeft,
    text: due ? "today" : daysLeft <= 1 ? (remaining < 1 ? "today" : "1 day") : `${daysLeft} days`,
    due,
    every,
  };
}

/** Ring colour: green with plenty left, brass getting close, terracotta when due. */
export function gaugeColor(left: number): string {
  return left > 0.5
    ? "var(--color-leaf)"
    : left > 0.2
      ? "var(--color-brass)"
      : "var(--color-terracotta)";
}

/** "about every 6 days" */
export function rhythmText(every: number): string {
  const d = Math.round(every);
  return d <= 1
    ? "about every day"
    : d === 7
      ? "about once a week"
      : d === 14
        ? "about every 2 weeks"
        : `about every ${d} days`;
}

/**
 * The rhythm after logging now: the same rule as the database's log_chore(), so the gauge can show the
 * final number straight away. Learns 30% toward the real gap, between half and double the starting
 * rhythm; ignores the first log (no real gap yet), double taps and long gaps (over 2.5x).
 */
export function nextInterval(
  row: Pick<ChoreGaugeRow, "base_days" | "interval_days" | "last_done_at">,
  now: number,
  hasPriorLog: boolean,
): number {
  const every = Number(row.interval_days),
    base = Number(row.base_days);
  const gap = (now - Date.parse(row.last_done_at)) / DAY;
  if (!hasPriorLog || gap < every * 0.25 || gap > every * 2.5) return every;
  return Math.round(Math.max(base * 0.5, Math.min(base * 2, every * 0.7 + gap * 0.3)) * 100) / 100;
}
