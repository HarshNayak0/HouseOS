import { describe, expect, it } from "vitest";
import { gaugeFor, nextInterval, rhythmText } from "@/lib/chores";

const DAY = 86_400_000;
const now = Date.parse("2026-11-30T12:00:00Z");
const row = (daysAgo: number, every = 7) => ({
  key: "laundry" as const,
  interval_days: every,
  last_done_at: new Date(now - daysAgo * DAY).toISOString(),
});

describe("chore gauges", () => {
  it("runs down from full to due", () => {
    expect(gaugeFor(row(0), now)).toMatchObject({
      level: 0,
      left: 1,
      daysLeft: 7,
      text: "7 days",
      due: false,
    });
    const half = gaugeFor(row(3.5), now);
    expect(half.left).toBeCloseTo(0.5);
    expect(half.text).toBe("3 days");
    expect(gaugeFor(row(6.2), now).text).toBe("today");
    expect(gaugeFor(row(7), now)).toMatchObject({ due: true, daysLeft: 0, left: 0 });
  });
  it("overdue is capped, and never goes negative", () => {
    const g = gaugeFor(row(30), now);
    expect(g.level).toBe(1.5);
    expect(g.left).toBe(0);
  });
  it("uses the learned rhythm", () => {
    expect(gaugeFor(row(2, 4), now).text).toBe("2 days");
    expect(rhythmText(6.4)).toBe("about every 6 days");
    expect(rhythmText(14)).toBe("about every 2 weeks");
  });
});

describe("learning (mirrors log_chore)", () => {
  const r = (daysAgo: number, every = 7) => ({
    base_days: 7,
    interval_days: every,
    last_done_at: new Date(now - daysAgo * DAY).toISOString(),
  });
  it("doesn't learn from the first log", () => {
    expect(nextInterval(r(3.5), now, false)).toBe(7);
  });
  it("moves 30% toward the real gap", () => {
    expect(nextInterval(r(5), now, true)).toBe(6.4);
  });
  it("ignores double taps and long gaps, and stays within half to double", () => {
    expect(nextInterval(r(0.5), now, true)).toBe(7);
    expect(nextInterval(r(20), now, true)).toBe(7);
    expect(nextInterval(r(14, 13), now, true)).toBe(13.3);
    expect(nextInterval(r(30, 14), now, true)).toBe(14);
  });
});
