import type { BookSpecification } from "../../domain/specifications/BookSpecification";
import type { LibrarySort } from "../strategies/LibrarySort";
import type { ReadingStatusValue } from "../../domain/value-objects/ReadingStatus";

export interface LibraryBook {
  readonly id: number;
  readonly title: string;
  readonly authorNames: readonly string[];
  readonly status: ReadingStatusValue;
  readonly coverPath: string | null;
  readonly rating: number | null;
  readonly currentPage: number | null;
  readonly pageCount: number | null;
  readonly snippet?: string;
}

export interface LibraryQuery {
  readonly search?: string;
  readonly specification?: BookSpecification;
  readonly sort?: LibrarySort;
}

export interface LibraryFacetOptions {
  readonly genre: readonly { readonly id: number; readonly label: string }[];
  readonly tag: readonly { readonly id: number; readonly label: string }[];
  readonly composedYear: readonly number[];
}

export interface LibraryRepository {
  list(query?: LibraryQuery): Promise<readonly LibraryBook[]>;
  facetOptions(): Promise<LibraryFacetOptions>;
}
