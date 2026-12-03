const aliases = {
  title: ["title"],
  subtitle: ["subtitle", "sub title"],
  authors: ["author", "authors", "author name", "author names"],
  bio: ["bio", "biography", "bios", "biographies"],
  bornYear: ["born year", "birth year", "birth date", "birth years"],
  diedYear: ["died year", "death year", "death date", "death years"],
  nationality: ["nationality", "nationalities"],
  language: ["language"],
  publisher: ["publisher", "publishing house"],
  composedYear: ["composed year", "composition year", "year written"],
  publishedYear: ["published year", "publication year", "year published", "publication date"],
  pageCount: ["page count", "pages", "page total", "number of pages"],
  isbn: ["isbn", "isbn10", "isbn13"],
  series: ["series"],
  seriesName: ["series name"],
  seriesNumber: ["series number", "volume number"],
  genres: ["genre", "genres"],
  tags: ["tag", "tags"],
  summary: ["summary", "synopsis"],
  context: ["context"],
  ideas: ["key ideas", "key idea", "theme", "themes", "starter note"],
  relatedBooks: ["related books", "related book", "related title"],
  quotes: ["notable quotes", "quotes", "quotation", "quotations"],
} as const;

export type ImportConfidenceField = keyof typeof aliases;

export function importConfidenceFields(notes: string): ReadonlySet<ImportConfidenceField> {
  const text = ` ${notes.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim()} `;
  return new Set((Object.keys(aliases) as ImportConfidenceField[]).filter((field) =>
    aliases[field].some((phrase) => text.includes(` ${phrase} `)),
  ));
}
