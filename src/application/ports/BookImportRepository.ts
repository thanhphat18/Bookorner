import type { Book } from "../../domain/entities/Book";
import type { CoverChange } from "./CoverStorage";
import type { ImportedBookDetails, ImportResult } from "./ImportedBookDetails";

export interface BookImportRepository {
  insertImported(
    book: Book, imported: ImportedBookDetails, cover: CoverChange | undefined,
    acknowledgedIds: readonly number[],
  ): Promise<ImportResult>;
}
