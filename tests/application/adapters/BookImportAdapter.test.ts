import { expect, test } from "vitest";
import { BookImportAdapter } from "../../../src/application/adapters/BookImportAdapter";
import { importConfidenceFields } from "../../../src/lib/importConfidenceFields";
import { readImportFields } from "../../../src/ui/components/BookImportFields";
import prompt from "../../../BOOK_RESEARCH_PROMPT.md?raw";

const adapter = new BookImportAdapter();

test("adapts the research prompt sample and strips JSON or Markdown tilde fences", () => {
  const sample = prompt.match(/```json\r?\n([\s\S]*?)\r?\n```/)?.[1];
  if (sample === undefined) throw new Error("The research prompt must include a JSON example.");
  const draft = adapter.parse("\uFEFF " + "```JSON\r\n" + sample + "\r\n```  ");
  expect(draft.book).toMatchObject({
    title: "Example Title", authorNames: ["Jane Doe"], publisher: null, publishedYear: 2015,
    composedYear: null, editionYearConfirmed: false, pageCount: null,
  });
  expect(draft.authors).toEqual([
    { name: "Jane Doe", bio: null, bornYear: 1960, diedYear: null, nationality: "British" },
  ]);
  expect(draft.genres).toEqual(["History"]);
  expect(draft.tags).toEqual(["Social Class", "Social institutions shape access to education.", "Power"]);
  expect(draft.ideaNote).toContain("### Key ideas\n- Social institutions shape access to education.");
  expect(draft.ideaNote).toContain("### Themes\n- Power");
  expect(importConfidenceFields(draft.confidenceNotes)).toEqual(new Set(["publisher", "pageCount"]));
  expect(adapter.parse(`~~~json\n${sample}\n~~~`)).toEqual(draft);
});

test("accepts missing or null optional fields and rejects missing identity, malformed and unsupported JSON", () => {
  const draft = adapter.parse(JSON.stringify({
    schema_version: 1, title: " Minimal ", authors: null, isbn: null, genres: null, series: null,
  }));
  expect(draft.book).toMatchObject({ title: "Minimal", isbn: null, authorNames: [] });
  expect(draft.genres).toEqual([]);
  expect(draft.ideaNote).toBe("");
  expect(() => adapter.parse('{"schema_version":1}')).toThrow(/title/);
  expect(() => adapter.parse('{"title":"Example"}')).toThrow(/schema_version.*version 1/);
  expect(() => adapter.parse('{"schema_version":2,"title":"Example"}')).toThrow(/schema_version.*version 1/);
  expect(() => adapter.parse('{"schema_version":1,"title":"X","page_count":"99"}')).toThrow(/page_count/);
  expect(() => adapter.parse('{"schema_version":1,"title":"X","rating":5}')).toThrow(/rating/);
  expect(() => adapter.parse('{"title":')).toThrow(/not valid JSON/);
  expect(() => adapter.parse("  ")).toThrow(/paste book json/i);
});

test("uses edited form values and includes quotes only when individually selected", () => {
  const draft = adapter.parse(JSON.stringify({
    schema_version: 1, title: "Sample", authors: [{ name: "Jane Doe" }],
    notable_quotes: ["Quote one", "Quote two"], related_books: [{ title: "Suggestion" }, { older_format: true }],
    confidence_notes: "Check authors[0].born_year and notable_quotes.",
  }));
  expect(draft).not.toHaveProperty("related");
  const form = new FormData();
  expect(() => readImportFields(form, draft)).toThrow(/choose an identity/i);
  form.set("import-author-0-choice", "new");
  form.set("import-author-0-name", "Doe, Jane");
  form.set("import-author-0-born", "1960");
  form.set("import-genres", "History");
  form.set("import-tags", " society\n memory ");
  form.set("import-idea", "Edited starter note");
  form.set("import-quote-1", "on");
  expect(importConfidenceFields(draft.confidenceNotes)).toEqual(new Set(["authors", "bornYear", "quotes"]));
  expect(readImportFields(form, draft)).toEqual({
    authorSelections: [{ kind: "new", profile: {
      name: "Doe, Jane", bornYear: 1960, diedYear: null, bio: null, nationality: null,
    } }],
    details: {
      genres: ["History"], tags: ["society", "memory"],
      notes: [
        { kind: "idea", content: "Edited starter note", page: null },
        { kind: "quote", content: "Quote two", page: null },
      ],
    },
  });
  form.set("import-author-0-choice", "5");
  expect(readImportFields(form, draft).authorSelections).toEqual([{ kind: "existing", id: 5 }]);
  form.set("import-author-0-choice", "skip");
  expect(readImportFields(form, draft).authorSelections).toEqual([]);
});

test("adapts both years and retains legacy metadata in version 1 imports", () => {
  const input = {
    schema_version: 1, title: "Early work", subtitle: "Earlier subtitle", isbn: "9780306406157",
    series: { name: "Archive", number: 2.5 }, composed_year: -520, published_year: 1998,
  };
  expect(adapter.parse(JSON.stringify(input)).book).toMatchObject({
    composedYear: -520, publishedYear: 1998, editionYearConfirmed: false,
    subtitle: "Earlier subtitle", isbn: "9780306406157", seriesName: "Archive", seriesNumber: 2.5,
  });
  for (const field of ["published_year", "composed_year"]) {
    for (const invalid of [0, -0.5, 10000, "1998"]) {
      expect(() => adapter.parse(JSON.stringify({ ...input, [field]: invalid }))).toThrow(field);
    }
  }
});
