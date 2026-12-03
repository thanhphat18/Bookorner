import { Book, type BookInput } from "../../domain/entities/Book";
import type { AuthorDetails } from "../../domain/entities/AuthorSelection";
import { ValidationError } from "../../domain/errors/ValidationError";
import { batchBookImportSchema, batchEnvelopeSchema, legacyBookImportSchema, relatedBookSchema } from "../../lib/bookImportSchema";

export interface RelatedBookSuggestion {
  readonly title: string;
  readonly author?: string | null;
  readonly relation?: string | null;
}

export interface BookImportDraft {
  readonly book: BookInput;
  readonly authors: readonly AuthorDetails[];
  readonly genres: readonly string[];
  readonly tags: readonly string[];
  readonly ideaNote: string;
  readonly quotes: readonly string[];
  readonly relatedBooks: readonly RelatedBookSuggestion[];
  readonly omittedRelatedBooks: boolean;
  readonly confidenceNotes: string;
}

export interface ImportEntry {
  readonly key: number;
  readonly version: 1 | 2;
  readonly source: string;
  readonly draft?: BookImportDraft;
  readonly errors: readonly string[];
}

const fencedJson = /^(?:```(?:json)?[ \t]*\r?\n([\s\S]*?)\r?\n```|~~~(?:json)?[ \t]*\r?\n([\s\S]*?)\r?\n~~~)$/i;

function decode(text: string): unknown {
  const trimmed = text.trim();
  if (!trimmed) throw new ValidationError("Paste book JSON first.");
  const fence = fencedJson.exec(trimmed);
  try {
    return JSON.parse(fence?.[1] ?? fence?.[2] ?? trimmed);
  } catch {
    throw new ValidationError("This is not valid JSON. Paste a complete JSON object, optionally inside a JSON code fence.");
  }
}

function issues(error: { readonly issues: readonly { readonly path: readonly PropertyKey[]; readonly message: string }[] }) {
  return error.issues.map(({ path, message }) => `${path.join(".") || "Book data"}: ${message}`);
}

export class BookImportAdapter {
  parse(paste: string): readonly ImportEntry[] {
    const value = decode(paste);
    if (typeof value !== "object" || value === null || !("schema_version" in value)) {
      throw new ValidationError("schema_version is required. Use version 1 or 2.");
    }
    if (value.schema_version === 1) return [this.validate(0, 1, JSON.stringify(value, null, 2))];
    if (value.schema_version !== 2) throw new ValidationError("Unsupported schema_version. Use version 1 or 2.");
    const envelope = batchEnvelopeSchema.safeParse(value);
    if (!envelope.success) throw new ValidationError(issues(envelope.error).join("\n"));
    return envelope.data.books.map((book, key) => this.validate(key, 2, JSON.stringify(book, null, 2)));
  }

  validate(key: number, version: 1 | 2, source: string): ImportEntry {
    const entry = { key, version, source };
    try {
      const value = decode(source);
      const parsed = (version === 1 ? legacyBookImportSchema : batchBookImportSchema).safeParse(value);
      if (!parsed.success) return { ...entry, errors: issues(parsed.error) };
      const data = parsed.data;
      const legacy = "schema_version" in data ? data : null;
      const authors = (data.authors ?? []).map((author) => ({
        name: author.name, bio: author.bio || null, nationality: author.nationality || null,
        bornYear: author.born_year ?? null, diedYear: author.died_year ?? null,
      }));
      const ideas = data.key_ideas ?? [];
      const themes = data.themes ?? [];
      const book: BookInput = {
        title: data.title, subtitle: legacy?.subtitle,
        language: data.language, publisher: data.publisher, publishedYear: data.published_year,
        composedYear: data.composed_year, editionYearConfirmed: false,
        pageCount: data.page_count, isbn: legacy?.isbn, seriesName: legacy?.series?.name,
        seriesNumber: legacy?.series?.number, summary: data.summary, context: data.context,
      };
      // Surface domain-level failures such as an invalid legacy ISBN in the queue.
      Book.create(book);
      const related: unknown = data.related_books;
      const suggestions = Array.isArray(related) ? related : [];
      const relatedBooks = suggestions.flatMap((suggestion) => {
        const parsed = relatedBookSchema.safeParse(suggestion);
        return parsed.success ? [parsed.data] : [];
      });
      return {
        ...entry, errors: [], draft: {
          book, authors, genres: data.genres ?? [],
          tags: [...new Set([...(data.tags ?? []), ...ideas, ...themes])],
          ideaNote: [
            ideas.length ? ["### Key ideas", ...ideas.map((idea) => `- ${idea}`)].join("\n") : "",
            themes.length ? ["### Themes", ...themes.map((theme) => `- ${theme}`)].join("\n") : "",
          ].filter(Boolean).join("\n\n"),
          quotes: data.notable_quotes ?? [], relatedBooks,
          omittedRelatedBooks: (related != null && !Array.isArray(related)) || suggestions.length !== relatedBooks.length,
          confidenceNotes: data.confidence_notes ?? "",
        },
      };
    } catch (cause) {
      if (cause instanceof ValidationError) return { ...entry, errors: [cause.message] };
      throw cause;
    }
  }
}
