import type { LibraryBook, LibraryRepository } from "../ports/LibraryRepository";

export class LibraryService {
  constructor(private readonly repository: LibraryRepository) {}

  list(): Promise<readonly LibraryBook[]> {
    return this.repository.list();
  }
}
