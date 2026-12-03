import { expect, test } from "vitest";
import { formatBookYear, readBookYear } from "../../src/lib/bookYear";

test("parses whole year input, leaves blanks unknown, and distinguishes BCE in display", () => {
  expect(readBookYear("  ")).toBeNull();
  expect(readBookYear(" 2001 ")).toBe(2001);
  expect(readBookYear("-420")).toBe(-420);
  for (const input of ["1e3", "0x1", "420 BCE", "10.5", "abc"]) {
    expect(readBookYear(input)).toBeNaN();
  }
  expect(formatBookYear(-420)).toBe("420 BCE");
  expect(formatBookYear(2001)).toBe("2001");
  expect(formatBookYear(null)).toBe("Unknown");
});
