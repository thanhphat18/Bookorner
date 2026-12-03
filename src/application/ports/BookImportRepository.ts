import type { BookDetails } from "../../domain/entities/Book";
import type { ImportResult, ImportReview, ReviewedImport } from "./ImportedBookDetails";

export interface ImportBatchPayload {
  readonly entries: readonly (Omit<ReviewedImport, "book"> & { readonly book: BookDetails })[];
  readonly skipped?: number;
}

export interface BookImportRepository {
  importReceipt(requestId: string): Promise<Extract<ImportResult, { kind: "saved" }> | null>;
  reviewImport(payload: ImportBatchPayload): Promise<readonly ImportReview[]>;
  saveImport(requestId: string, payload: ImportBatchPayload): Promise<ImportResult>;
}
