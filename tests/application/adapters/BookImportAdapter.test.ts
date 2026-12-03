import { expect, test } from "vitest";
import { BookImportAdapter } from "../../../src/application/adapters/BookImportAdapter";
import { importConfidenceFields } from "../../../src/lib/importConfidenceFields";
import { readImportFields } from "../../../src/ui/components/BookImportFields";
import prompt from "../../../BOOK_RESEARCH_PROMPT.md?raw";

const adapter = new BookImportAdapter();

function one(value: object) {
  return adapter.parse(JSON.stringify(value))[0];
}

test("adapts the v2 research prompt, including one-book envelopes and both outer fence styles", () => {
  const sample = prompt.match(/```json\r?\n([\s\S]*?)\r?\n```/)?.[1];
  if (!sample) throw new Error("The research prompt must include a JSON example.");
  const entries = adapter.parse("\uFEFF ```JSON\r\n" + sample + "\r\n```  ");
  expect(entries).toHaveLength(1);
  const [{ draft, errors }] = entries;
  expect(errors).toEqual([]);
  expect(draft?.book).toMatchObject({
    title: "Example Title", publisher: null, publishedYear: 2015,
    composedYear: null, editionYearConfirmed: false, pageCount: null,
  });
  expect(draft?.authors).toEqual([
    { name: "Jane Doe", bio: null, bornYear: 1960, diedYear: null, nationality: "British" },
  ]);
  expect(draft?.tags).toEqual(["Social Class", "Social institutions shape access to education.", "Power"]);
  expect(draft?.ideaNote).toContain("### Themes\n- Power");
  expect(importConfidenceFields(draft?.confidenceNotes ?? "")).toEqual(new Set(["publisher", "pageCount"]));
  expect(adapter.parse(`~~~json\n${sample}\n~~~`)).toEqual(entries);
});

test("isolates invalid entries and revalidates edited book JSON", () => {
  const [good, missing, badYear, personal, legacyFields] = adapter.parse(JSON.stringify({
    schema_version: 2,
    books: [
      { title: "Ready", composed_year: -520, related_books: [{title: "Other work", relation: "same theme"}] },
      { authors: [] },
      { title: "Invalid year", published_year: 0 },
      { title: "No personal fields", rating: 5, review: "AI review", current_page: 42 },
      { title: "No legacy fields in v2", subtitle: "Legacy" },
    ],
  }));
  expect(good.draft?.relatedBooks).toEqual([{ title: "Other work", relation: "same theme" }]);
  expect(good.draft?.book.composedYear).toBe(-520);
  expect(missing.draft).toBeUndefined();
  expect(missing.errors.join()).toMatch(/title/);
  expect(badYear.errors.join()).toMatch(/published_year/);
  expect(personal.errors.join()).toMatch(/rating.*review.*current_page/);
  expect(legacyFields.errors.join()).toMatch(/subtitle/);
  expect(adapter.validate(missing.key, missing.version, '{"title":"Edited"}').draft?.book.title).toBe("Edited");
});

test("validates the envelope and the 50-book boundary before review", () => {
  const books = Array.from({ length: 50 }, (_, index) => ({ title: `Book ${index}` }));
  expect(adapter.parse(JSON.stringify({ schema_version: 2, books }))).toHaveLength(50);
  expect(() => adapter.parse(JSON.stringify({ schema_version: 2, books: [...books, books[0]] }))).toThrow(/50 books/);
  expect(() => adapter.parse('{"schema_version":2,"books":[]}')).toThrow(/at least one/);
  expect(() => adapter.parse('{"schema_version":2,"books":[],"title":"wrong"}')).toThrow(/title/);
  expect(() => adapter.parse('{"schema_version":3,"books":[]}')).toThrow(/Unsupported schema_version/);
  expect(() => adapter.parse('{"title":"No version"}')).toThrow(/schema_version is required/);
  expect(() => adapter.parse('{"title":')).toThrow(/not valid JSON/);
  expect(() => adapter.parse("   ")).toThrow(/paste book JSON/i);
});

test("keeps supported v1 metadata and flags malformed older related suggestions", () => {
  const entry = one({
    schema_version: 1, title: "Early work", subtitle: "Earlier subtitle", isbn: "9780306406157",
    series: { name: "Archive", number: 2.5 }, composed_year: -520, published_year: 1998,
    related_books: [{ title: "Suggested" }, { old_format: true }],
  });
  expect(entry.draft?.book).toMatchObject({
    composedYear: -520, publishedYear: 1998, editionYearConfirmed: false,
    subtitle: "Earlier subtitle", isbn: "9780306406157", seriesName: "Archive", seriesNumber: 2.5,
  });
  expect(entry.draft?.relatedBooks).toEqual([{title: "Suggested"}]);
  expect(entry.draft?.omittedRelatedBooks).toBe(true);
  for (const field of ["published_year", "composed_year"]) {
    for (const invalid of [0, -0.5, 10000, "1998"]) {
      expect(one({schema_version: 1, title: "Invalid", [field]: invalid}).errors.join()).toContain(field);
    }
  }
});

test("requires explicit author decisions and saves only individually confirmed quotes", () => {
  const { draft } = one({
    schema_version: 1, title: "Book", authors: [{ name: "Jane Doe" }],
    notable_quotes: ["Quote one", "Quote two"],
  });
  if (!draft) throw new Error("Unexpected invalid fixture");
  const form = new FormData();
  expect(() => readImportFields(form, draft, 4)).toThrow(/choose an identity/i);
  form.set("import-author-0-choice", "new");
  form.set("import-author-0-name", "Doe, Jane");
  form.set("import-author-0-born", "1960");
  form.set("import-idea", "Edited note");
  form.set("import-quote-1", "on");
  const reviewed = readImportFields(form, draft, 4);
  expect(reviewed).toMatchObject({
    authorSelections: [{ kind: "new", batchKey: "4-0", profile: { name: "Doe, Jane", bornYear: 1960 } }],
    details: { notes: [
      {kind: "idea", content: "Edited note", page: null},
      {kind: "quote", content: "Quote two", page: null},
    ], links: [] },
  });
  form.set("import-author-0-choice", "5");
  expect(readImportFields(form, draft, 4).authorSelections).toEqual([{ kind: "existing", id: 5 }]);
  form.set("import-author-0-choice", "skip");
  expect(readImportFields(form, draft, 4).authorSelections).toEqual([]);
  form.set("import-author-0-choice", "batch:2-0");
  const profile = { name: "Jane Doe", bio: null, nationality: null, bornYear: null, diedYear: null };
  expect(readImportFields(form, draft, 4, [{ key: "2-0", profile }]).authorSelections)
    .toEqual([{ kind: "new", batchKey: "2-0", profile }]);
});
