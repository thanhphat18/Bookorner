import { expect, test } from "vitest";
import { readPage, readingProgress } from "../../../src/domain/reading/progress";

test("shows unset and unknown positions, calculates percentages and caps reduced totals", () => {
  expect(readingProgress(null, 300)).toEqual({ percent: null, total: 300, needsCorrection: false });
  for (const unknown of [null, 0, -1]) {
    expect(readingProgress(84, unknown)).toEqual({ percent: null, total: null, needsCorrection: false });
  }
  expect(readingProgress(84, 300)).toEqual({ percent: 28, total: 300, needsCorrection: false });
  expect(readingProgress(299, 300).percent).toBe(99);
  expect(readingProgress(84, 70)).toEqual({ percent: 100, total: 70, needsCorrection: true });
});

test("allows only whole positive positions within the known total", () => {
  expect(readPage(" 84 ", 300)).toBe(84);
  expect(readPage("300", null)).toBe(300);
  expect(readPage("300", 300)).toBe(300);
  for (const value of ["", "0", "-1", "7.5", "1e2", "9007199254740992"]) {
    expect(() => readPage(value, null)).toThrow(/positive whole/);
  }
  expect(() => readPage("301", 300)).toThrow(/1 to 300/);
});
