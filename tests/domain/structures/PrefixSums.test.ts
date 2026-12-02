import { expect, test } from "vitest";
import { PrefixSums } from "../../../src/domain/structures/PrefixSums";

test("answers half-open range totals, including empty and negative-value ranges", () => {
  const totals = new PrefixSums([6, -2, 8, 0]);
  expect(totals.sum(0, 4)).toBe(12);
  expect(totals.sum(1, 3)).toBe(6);
  expect(totals.sum(4, 4)).toBe(0);
  expect(new PrefixSums([]).sum(0, 0)).toBe(0);
  expect(() => totals.sum(-1, 2)).toThrow(RangeError);
  expect(() => totals.sum(2, 1)).toThrow(RangeError);
  expect(() => totals.sum(0, 5)).toThrow(RangeError);
});
