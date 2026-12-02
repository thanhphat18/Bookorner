import type { BookInput } from "../../domain/entities/Book";
import { ValidationError } from "../../domain/errors/ValidationError";
import { bookImportSchema } from "../../lib/bookImportSchema";
import type { ImportedAuthor } from "../ports/ImportedBookDetails";

export interface BookImportDraft {
  readonly book: BookInput;
  readonly authors: readonly ImportedAuthor[];
  readonly genres: readonly string[];
  readonly tags: readonly string[];
  readonly ideaNote: string;
  readonly quotes: readonly string[];
  readonly related: readonly { readonly title: string; readonly author?: string | null; readonly relation?: string | null }[];
  readonly confidenceNotes: string;
}

const fencedJson = /^(?:```(?:json)?[ \t]*\r?\n([\s\S]*?)\r?\n```|~~~(?:json)?[ \t]*\r?\n([\s\S]*?)\r?\n~~~)$/i;

export class BookImportAdapter {
  parse(pasted: string): BookImportDraft {
    const trimmed = pasted.trim();
    if (!trimmed) throw new ValidationError("Paste book JSON first.");
    const fence = fencedJson.exec(trimmed);
    let value: unknown;
    try {
      value = JSON.parse(fence?.[1] ?? fence?.[2] ?? trimmed);
    } catch {
      throw new ValidationError("This is not valid JSON. Paste a complete JSON object, optionally inside a JSON code fence.");
    }

    const parsed = bookImportSchema.safeParse(value);
    if (!parsed.success) {
      const errors = parsed.error.issues.map(({ path, message }) => `${path.join(".") || "Book data"}: ${message}`);
      throw new ValidationError(errors.join("\n"));
    }

    const data = parsed.data;
    const authors = (data.authors ?? []).map((author) => ({
      name: author.name, bio: author.bio || null, nationality: author.nationality || null,
      bornYear: author.born_year ?? null, diedYear: author.died_year ?? null,
    }));
    const ideas = data.key_ideas ?? [];
    const themes = data.themes ?? [];
    const noteSections = [
      ideas.length ? ["### Key ideas", ...ideas.map((idea) => `- ${idea}`)].join("\n") : "",
      themes.length ? ["### Themes", ...themes.map((theme) => `- ${theme}`)].join("\n") : "",
    ];

    return {
      book: {
        title: data.title, subtitle: data.subtitle, authorNames: authors.map(({ name }) => name),
        language: data.language, publisher: data.publisher, publishedYear: data.published_year,
        pageCount: data.page_count, isbn: data.isbn, seriesName: data.series?.name,
        seriesNumber: data.series?.number, summary: data.summary, context: data.context,
      },
      authors,
      genres: data.genres ?? [],
      tags: [...new Set([...(data.tags ?? []), ...ideas, ...themes])],
      ideaNote: noteSections.filter(Boolean).join("\n\n"),
      quotes: data.notable_quotes ?? [],
      related: data.related_books ?? [],
      confidenceNotes: data.confidence_notes ?? "",
    };
  }
}
