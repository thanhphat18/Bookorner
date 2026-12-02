import { describe, expect, test } from "vitest";
import {
  allocateFocusDays, elapsedFocusMillis, nextBlock, pauseTimer, remainingMillis,
  resumeTimer, reviewTimer, settleTimer, startTimer,
} from "../../../src/domain/reading/timer";

const minute = 60_000;
const zone = "Asia/Ho_Chi_Minh";
const beforeMidnight = Date.parse("2026-12-02T16:55:00.000Z");

describe("reading timer", () => {
  test("keeps paused time across serialization and excludes interruptions and breaks", () => {
    const initial = startTimer("original", 1, 84, beforeMidnight, 10 * minute, zone);
    const paused = pauseTimer(initial, beforeMidnight + 2 * minute);
    const resumedTime = beforeMidnight + 5 * minute;
    const restarted = JSON.parse(JSON.stringify(paused)) as typeof paused;
    expect(remainingMillis(restarted, resumedTime)).toBe(8 * minute);
    const active = resumeTimer(restarted, resumedTime, zone);
    const focusEnd = resumedTime + 8 * minute;
    const elapsed = settleTimer(active, focusEnd + 10 * minute);
    expect(elapsed.phase).toEqual({ kind: "complete", block: "focus", at: focusEnd });
    expect(elapsedFocusMillis(elapsed, focusEnd)).toBe(10 * minute);

    const rest = nextBlock(elapsed, focusEnd + minute, 5 * minute, zone);
    const review = reviewTimer(rest, focusEnd + 3 * minute, 84);
    expect(review).toMatchObject({ id: "original", startPage: 84, phase: { kind: "review", endingPage: "84" } });
    expect(allocateFocusDays(review.segments)).toEqual([
      { date: "2026-12-02", focusSeconds: 120 },
      { date: "2026-12-03", focusSeconds: 480 },
    ]);
  });

  test("splits midnight focus and caps expiry even after relaunch in a different zone", () => {
    const initial = startTimer("midnight", 1, null, beforeMidnight, 10 * minute, zone);
    const review = reviewTimer(initial, beforeMidnight + 200 * minute, null);
    expect(review.phase).toEqual({ kind: "review", at: beforeMidnight + 10 * minute, endingPage: "" });
    expect(allocateFocusDays(review.segments)).toEqual([
      { date: "2026-12-02", focusSeconds: 300 },
      { date: "2026-12-03", focusSeconds: 300 },
    ]);
    const sameTimeDifferentZone = startTimer("other", 2, null, beforeMidnight, 10 * minute, "America/Los_Angeles");
    expect(allocateFocusDays(reviewTimer(sameTimeDifferentZone, beforeMidnight + 11 * minute, null).segments)).toEqual([
      { date: "2026-12-02", focusSeconds: 600 },
    ]);
  });

  test("keeps adjacent subsecond focus segments and ends early", () => {
    const initial = startTimer("early", 1, 84, beforeMidnight, 25 * minute, zone);
    const paused = pauseTimer(initial, beforeMidnight + 600);
    const resumed = resumeTimer(paused, beforeMidnight + 10 * minute, zone);
    const review = reviewTimer(resumed, beforeMidnight + 10 * minute + 600, 85);
    expect(allocateFocusDays(review.segments).reduce((total, day) => total + day.focusSeconds, 0)).toBe(1);
    expect(elapsedFocusMillis(review, beforeMidnight + 20 * minute)).toBe(1200);
  });
});
