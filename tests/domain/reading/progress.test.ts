import { expect, test } from "vitest";
import { readPage, readingProgress } from "../../../src/domain/reading/progress";

test("shares one display model for unset, unknown, final and out-of-range progress", () => {
  expect(readingProgress(null, 210)).toMatchObject({ currentPage: null, percent: null, total: 210, needsCorrection: false });
  for (const unknown of [null, 0, -1, 51.5]) {
    expect(readingProgress(84, unknown)).toMatchObject({ currentPage: 84, percent: null, total: null, needsCorrection: false });
  }
  expect(readingProgress(84, 210)).toMatchObject({ currentPage: 84, percent: 40, total: 210, needsCorrection: false });
  expect(readingProgress(84, 300).percent).toBe(28);
  expect(readingProgress(299, 300).percent).toBe(99);
  expect(readingProgress(210, 210).percent).toBe(100);
  expect(readingProgress(84, 70)).toMatchObject({ currentPage: 84, percent: 100, total: 70, needsCorrection: true });
  for (const invalid of [0, -2, 6.5, NaN]) {
    expect(readingProgress(invalid, 210)).toMatchObject({ currentPage: null, percent: null, needsCorrection: true });
  }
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
