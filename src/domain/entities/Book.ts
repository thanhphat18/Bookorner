import { validateAuthorSelections, type AuthorSelection } from "./AuthorSelection";
import { ValidationError } from "../errors/ValidationError";
import { CoverPath } from "../value-objects/CoverPath";
import { Isbn } from "../value-objects/Isbn";
import { isBookYear, PublishedYear, validateBookYear } from "../value-objects/PublishedYear";
import { Rating } from "../value-objects/Rating";
import { ReadingStatus, type ReadingStatusValue } from "../value-objects/ReadingStatus";

export const bookFormats = ["paper", "ebook", "audio"] as const;
export const bookSourceTypes = ["bought", "borrowed", "library", "gift", "pdf"] as const;

export interface BookDetails {
  readonly title: string;
  readonly subtitle: string | null;
  readonly authorNames: readonly string[];
  readonly authorSelections: readonly AuthorSelection[];
  readonly isbn: string | null;
  readonly language: string | null;
  readonly publisher: string | null;
  readonly publishedYear: number | null;
  readonly composedYear: number | null;
  readonly editionYearConfirmed: boolean;
  readonly pageCount: number | null;
  readonly seriesName: string | null;
  readonly seriesNumber: number | null;
  readonly status: ReadingStatusValue;
  readonly rating: number | null;
  readonly startedOn: string | null;
  readonly finishedOn: string | null;
  readonly format: (typeof bookFormats)[number] | null;
  readonly sourceType: (typeof bookSourceTypes)[number] | null;
  readonly sourceDetail: string | null;
  readonly location: string | null;
  readonly summary: string | null;
  readonly context: string | null;
  readonly keyTakeaway: string | null;
  readonly review: string | null;
  readonly coverPath: string | null;
}

export type BookInput = Pick<BookDetails, "title"> & Partial<Omit<BookDetails, "title">>;

export interface BookIdentity {
  readonly id: number;
  readonly createdAt: string;
  readonly updatedAt: string;
}

function optionalText(value: string | null | undefined): string | null {
  return value?.trim() || null;
}

function optionalDate(value: string | null | undefined, label: string): string | null {
  const date = optionalText(value);
  if (date === null) return null;

  const parsed = new Date(`${date}T00:00:00.000Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(parsed.getTime()) ||
      parsed.toISOString().slice(0, 10) !== date) {
    throw new ValidationError(`${label} must be a valid date.`);
  }
  return date;
}

export class Book {
  private constructor(
    readonly details: BookDetails,
    readonly identity: BookIdentity | null,
  ) {
    Object.freeze(this);
  }

  static create(input: BookInput): Book {
    return new Book(Book.validate(input), null);
  }

  static restore(identity: BookIdentity, input: BookInput): Book {
    if (!Number.isSafeInteger(identity.id) || identity.id < 1) {
      throw new ValidationError("Book ID must be a positive whole number.");
    }
    return new Book(Book.validate(input, true), Object.freeze({ ...identity }));
  }

  revise(changes: BookInput): Book {
    const publishedYear = changes.publishedYear === undefined
      ? this.details.publishedYear : changes.publishedYear;
    const unchangedYear = publishedYear === this.details.publishedYear;
    const editionYearConfirmed = changes.editionYearConfirmed
      ?? (unchangedYear ? this.details.editionYearConfirmed : true);
    return new Book(Book.validate({
      ...this.details, ...changes, publishedYear, editionYearConfirmed,
    }, unchangedYear), this.identity);
  }

  private static validate(input: BookInput, preservePublishedYear = false): BookDetails {
    const title = input.title.trim();
    if (!title) throw new ValidationError("Enter a book title.");

    const pageCount = input.pageCount ?? null;
    if (pageCount !== null && (!Number.isSafeInteger(pageCount) || pageCount < 1)) {
      throw new ValidationError("Page count must be a positive whole number.");
    }

    const seriesNumber = input.seriesNumber ?? null;
    if (seriesNumber !== null && (!Number.isFinite(seriesNumber) || seriesNumber < 0)) {
      throw new ValidationError("Series number must be zero or greater.");
    }

    const startedOn = optionalDate(input.startedOn, "Start date");
    const finishedOn = optionalDate(input.finishedOn, "Finish date");
    if (startedOn && finishedOn && finishedOn < startedOn) {
      throw new ValidationError("Finish date must be on or after the start date.");
    }

    const format = input.format ?? null;
    if (format !== null && !bookFormats.includes(format)) {
      throw new ValidationError("Choose a valid book format.");
    }

    const sourceType = input.sourceType ?? null;
    if (sourceType !== null && !bookSourceTypes.includes(sourceType)) {
      throw new ValidationError("Choose a valid source type.");
    }

    const names = (input.authorNames ?? []).map((name) => name.trim()).filter(Boolean);
    const authorNames = input.authorSelections === undefined ? [...new Set(names)] : names;

    // Migrations never reinterpret edition values already stored by older builds.
    const publishedYear = input.publishedYear == null ? null
      : preservePublishedYear ? input.publishedYear : PublishedYear.of(input.publishedYear).value;
    const isbn = optionalText(input.isbn);
    const coverPath = optionalText(input.coverPath);
    return Object.freeze({
      title,
      subtitle: optionalText(input.subtitle),
      authorNames: Object.freeze(authorNames),
      authorSelections: validateAuthorSelections(input.authorSelections ?? []),
      isbn: isbn === null ? null : Isbn.of(isbn).value,
      language: optionalText(input.language),
      publisher: optionalText(input.publisher),
      publishedYear,
      composedYear: input.composedYear == null ? null : validateBookYear(input.composedYear, "Composed year"),
      editionYearConfirmed: publishedYear !== null && isBookYear(publishedYear)
        && (input.editionYearConfirmed ?? !preservePublishedYear),
      pageCount,
      seriesName: optionalText(input.seriesName),
      seriesNumber,
      status: ReadingStatus.of(input.status ?? "want_to_read").value,
      rating: input.rating == null ? null : Rating.of(input.rating).value,
      startedOn,
      finishedOn,
      format,
      sourceType,
      sourceDetail: optionalText(input.sourceDetail),
      location: optionalText(input.location),
      summary: optionalText(input.summary),
      context: optionalText(input.context),
      keyTakeaway: optionalText(input.keyTakeaway),
      review: input.review ?? null,
      coverPath: coverPath === null ? null : CoverPath.of(coverPath).value,
    });
  }
}
