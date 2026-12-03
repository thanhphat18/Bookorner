import type { BookDetails } from "../entities/Book";
import type { ReadingStatusValue } from "../value-objects/ReadingStatus";

export interface BookFilters {
  readonly status?: ReadingStatusValue;
  readonly genre?: number;
  readonly tag?: number;
  readonly rating?: number;
  readonly composedYear?: number | "unknown";
  readonly format?: NonNullable<BookDetails["format"]>;
  readonly source?: NonNullable<BookDetails["sourceType"]>;
}

type Criterion = {
  [Key in keyof BookFilters]-?: { readonly field: Key; readonly value: NonNullable<BookFilters[Key]> };
}[keyof BookFilters];

// Each criterion in a specification must be satisfied by the same book.
export class BookSpecification {
  constructor(readonly criteria: readonly Criterion[]) {}

  and(other: BookSpecification): BookSpecification {
    return new BookSpecification([...this.criteria, ...other.criteria]);
  }

  static matching(filters: BookFilters): BookSpecification {
    return Object.entries(filters).reduce((specification, [field, value]) =>
      value === undefined ? specification : specification.and(new BookSpecification([{ field, value } as Criterion])),
    new BookSpecification([]));
  }
}
