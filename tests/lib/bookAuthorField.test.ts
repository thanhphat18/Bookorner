import { expect, test } from "vitest";
import { bookAuthorField, readBookAuthorField } from "../../src/lib/bookAuthorField";

test("an unrelated edit preserves author names containing commas", () => {
  const names = ["Doe, Jane", "John Roe"];
  const field = bookAuthorField(names);
  expect(field).toEqual({ multiline: true, value: "Doe, Jane\nJohn Roe" });
  expect(readBookAuthorField(field.value, field.multiline)).toEqual(names);
});

test("manual entry and existing plain names keep comma-separated entry", () => {
  const field = bookAuthorField(["Jane Doe", "John Roe"]);
  expect(field).toEqual({ multiline: false, value: "Jane Doe, John Roe" });
  expect(readBookAuthorField(" Jane Doe, , John Roe ", field.multiline)).toEqual(["Jane Doe", "John Roe"]);
});
