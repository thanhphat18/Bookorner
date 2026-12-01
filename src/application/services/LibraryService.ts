import { BookSpecification, type BookFilters } from "../../domain/specifications/BookSpecification";
import type { LibraryBook, LibraryFacetOptions, LibraryQuery, LibraryRepository } from "../ports/LibraryRepository";

export class LibraryService {
  constructor(private readonly repository: LibraryRepository) {}

  list(query: Omit<LibraryQuery, "specification"> & { readonly filters?: BookFilters } = {}): Promise<readonly LibraryBook[]> {
    const { filters, ...options } = query;
    return this.repository.list({ ...options, specification: BookSpecification.matching(filters ?? {}) });
  }

  facetOptions(): Promise<LibraryFacetOptions> {
    return this.repository.facetOptions();
  }
}
