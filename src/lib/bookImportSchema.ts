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

export const bookImportSchema = z.strictObject({
  schema_version: z.literal(1, { error: "Use schema version 1." }),
  title: requiredText,
  subtitle: unknownText,
  authors: list(authorSchema),
  language: unknownText,
  publisher: unknownText,
  published_year: unknownYear,
  composed_year: unknownYear,
  page_count: z.number().int().positive().nullish(),
  isbn: unknownText,
  series: z.strictObject({ name: unknownText, number: z.number().nonnegative().nullish() }).nullish(),
  genres: list(requiredText),
  tags: list(requiredText),
  summary: unknownText,
  context: unknownText,
  key_ideas: list(requiredText),
  themes: list(requiredText),
  notable_quotes: list(requiredText),
  // Older research JSON may include this field. Its contents are unused.
  related_books: z.unknown().optional(),
  confidence_notes: unknownText,
});

export type BookImportJson = z.infer<typeof bookImportSchema>;
