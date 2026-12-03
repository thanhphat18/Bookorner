import { z } from "zod";
import { isBookYear } from "../domain/value-objects/PublishedYear";

const requiredText = z.string().trim().min(1, "Enter non-empty text.");
const unknownText = z.string().trim().nullish();
const unknownYear = z.number().refine(isBookYear, "Enter a whole year from -9999 to 9999, excluding zero.").nullish();
const list = <T extends z.ZodType>(item: T) => z.array(item).nullish();

const authorSchema = z.strictObject({
  name: requiredText,
  bio: unknownText,
  born_year: unknownYear,
  died_year: unknownYear,
  nationality: unknownText,
}).refine(
  ({ born_year, died_year }) => born_year == null || died_year == null || died_year >= born_year,
  { path: ["died_year"], message: "Death year must be on or after birth year." },
);

export const maxImportBooks = 50;

export const relatedBookSchema = z.strictObject({
  title: requiredText,
  author: unknownText,
  relation: unknownText,
});

const common = {
  title: requiredText,
  authors: list(authorSchema),
  language: unknownText,
  publisher: unknownText,
  published_year: unknownYear,
  composed_year: unknownYear,
  page_count: z.number().int().positive().nullish(),
  genres: list(requiredText),
  tags: list(requiredText),
  summary: unknownText,
  context: unknownText,
  key_ideas: list(requiredText),
  themes: list(requiredText),
  notable_quotes: list(requiredText),
  confidence_notes: unknownText,
};

export const legacyBookImportSchema = z.strictObject({
  ...common,
  schema_version: z.literal(1),
  subtitle: unknownText,
  isbn: unknownText,
  series: z.strictObject({ name: unknownText, number: z.number().nonnegative().nullish() }).nullish(),
  related_books: z.unknown().optional(),
});

export const batchBookImportSchema = z.strictObject({
  ...common,
  related_books: list(relatedBookSchema),
});

export const batchEnvelopeSchema = z.strictObject({
  schema_version: z.literal(2),
  books: z.array(z.unknown()).min(1, "Include at least one book.").max(maxImportBooks, "Import at most 50 books."),
});
