import { expect, test } from "vitest";
import { activityBand, calendarDay, formatFocusDuration, readingCalendar } from "../../src/lib/readingCalendar";

test("uses summed seconds at each activity band boundary", () => {
  const minutes = [0, 14, 15, 29, 30, 59, 60];
  expect(minutes.map((value) => activityBand(value * 60))).toEqual([0, 1, 2, 2, 3, 3, 4]);
  expect(activityBand(10 * 60 + 5 * 60 - 1)).toBe(1);
  expect(activityBand(10 * 60 + 15 * 60)).toBe(2);
  expect(formatFocusDuration(899)).toBe("14 minutes 59 seconds");
  expect(formatFocusDuration(1)).toBe("1 second");
});

test("includes twelve rolling months in Monday-first columns across a leap day", () => {
  const { from, to, weeks } = readingCalendar(new Date(2024, 1, 29));
  const days = weeks.flat().filter(Boolean);
  expect([from, to, days.length]).toEqual(["2023-03-01", "2024-02-29", 366]);
  expect(weeks.map((week) => week.length).every((length) => length === 7)).toBe(true);
  expect(weeks[0].indexOf(from)).toBe(2);
  expect(calendarDay("2024-02-29").getDate()).toBe(29);
});
