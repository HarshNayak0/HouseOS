import { afterEach, describe, expect, it, vi } from "vitest";
import { answerWho, askWho } from "@/lib/whoDidIt";
import { fridgeCodeSchema } from "@/lib/schemas";

describe("who did it (fridge tablet)", () => {
  afterEach(() => vi.useRealTimers());

  it("asks, then remembers the answer for a minute", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(Date.UTC(2027, 0, 1)); // (well after the last answer)
    const first = askWho();
    answerWho("prerna");
    await expect(first).resolves.toBe("prerna");
    vi.advanceTimersByTime(30_000);
    await expect(askWho()).resolves.toBe("prerna"); // no question
    vi.advanceTimersByTime(61_000);
    const later = askWho(); // a minute after the last tap: asks again
    answerWho("harsh");
    await expect(later).resolves.toBe("harsh");
  });

  it("cancelling answers nothing and remembers nothing", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(Date.UTC(2028, 0, 1)); // (well after the last answer)
    const q = askWho();
    answerWho(null);
    await expect(q).resolves.toBeNull();
  });

  it("a newer question replaces an unanswered one", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(Date.UTC(2029, 0, 1)); // (well after the last answer)
    const a = askWho();
    const b = askWho();
    answerWho("harsh");
    await expect(a).resolves.toBeNull();
    await expect(b).resolves.toBe("harsh");
  });
});

describe("fridge code", () => {
  it("accepts 6 digits, with spaces", () => {
    expect(fridgeCodeSchema.parse("123 456")).toBe("123456");
    expect(fridgeCodeSchema.safeParse("12345").success).toBe(false);
  });
});
