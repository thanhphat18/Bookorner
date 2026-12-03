import { MaintenanceService } from "../application/services/MaintenanceService";
import { ReadingService } from "../application/services/ReadingService";
import { SqliteReadingRepository } from "./sqlite/SqliteReadingRepository";
import { StatsService } from "../application/services/StatsService";
import { TauriLibraryMaintenance } from "./files/TauriLibraryMaintenance";
import { SqliteReadingStatsRepository } from "./sqlite/SqliteReadingStatsRepository";
import { invoke } from "@tauri-apps/api/core";
import TauriDatabase from "@tauri-apps/plugin-sql";
import { BookImportAdapter } from "../application/adapters/BookImportAdapter";
import { BookImportService } from "../application/services/BookImportService";
import { AuthorService } from "../application/services/AuthorService";
import { CoverService } from "../application/services/CoverService";
import { BookService } from "../application/services/BookService";
import { LibraryService } from "../application/services/LibraryService";
import { NoteService } from "../application/services/NoteService";
import { ReviewService } from "../application/services/ReviewService";
import { TagService } from "../application/services/TagService";
import { TauriCoverStorage } from "./files/TauriCoverStorage";
import { LocalReviewDraftStorage } from "./files/LocalReviewDraftStorage";
import { SqliteNoteRepository } from "./sqlite/SqliteNoteRepository";
import { SqliteReviewRepository } from "./sqlite/SqliteReviewRepository";
import { SqliteTagRepository } from "./sqlite/SqliteTagRepository";
import { Database } from "./sqlite/Database";
import { SqliteAuthorRepository } from "./sqlite/SqliteAuthorRepository";
import { SqliteBookRepository } from "./sqlite/SqliteBookRepository";
import { SqliteLibraryRepository } from "./sqlite/SqliteLibraryRepository";

function createDatabase(): Database {
  const client = TauriDatabase.get("sqlite:bookorner.db");
  return new Database(client);
}

export function createBookRepository(): SqliteBookRepository {
  return new SqliteBookRepository(
    createDatabase(),
    (id, details, coverChange) => invoke("save_book", { id, details, coverChange }),
    (id) => invoke("delete_book", { id }),
    {
      receipt: (requestId) => invoke("import_receipt", { requestId }),
      review: (payload) => invoke("review_import", { payload }),
      save: (requestId, payload) => invoke("save_import_batch", { requestId, payload }),
    },
  );
}

export function createBookService(): BookService {
  return new BookService(createBookRepository());
}

export function createBookImportService(): BookImportService {
  return new BookImportService(new BookImportAdapter(), createBookRepository(), () => window.localStorage);
}

export function createCoverService(): CoverService {
  return new CoverService(new TauriCoverStorage());
}

export function createLibraryService(): LibraryService {
  return new LibraryService(new SqliteLibraryRepository(createDatabase()));
}

export function createAuthorService(): AuthorService {
  return new AuthorService(new SqliteAuthorRepository(createDatabase(), (change) =>
    invoke("change_author", { change }),
  ));
}

export function createNoteService(): NoteService {
  return new NoteService(new SqliteNoteRepository(createDatabase()));
}

export function createReviewService(): ReviewService {
  return new ReviewService(new SqliteReviewRepository(createDatabase()), new LocalReviewDraftStorage(() => window.localStorage));
}

export function createTagService(): TagService {
  return new TagService(new SqliteTagRepository(createDatabase(), (bookId, name, kind) =>
    invoke("attach_book_tag", { bookId, name, kind }),
  ));
}

export function createMaintenanceService(): MaintenanceService {
  return new MaintenanceService(new TauriLibraryMaintenance(), new TauriCoverStorage());
}

export function createStatsService(): StatsService {
  return new StatsService(new SqliteReadingStatsRepository(createDatabase()));
}

export function createReadingService(): ReadingService {
  return new ReadingService(new SqliteReadingRepository(createDatabase(),
    (bookId, page) => invoke("save_reading_position", { bookId, page }),
    (session) => invoke("save_reading_session", { session }),
  ));
}
