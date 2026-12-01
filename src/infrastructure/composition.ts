import { invoke } from "@tauri-apps/api/core";
import TauriDatabase from "@tauri-apps/plugin-sql";
import type { BookRepository } from "../application/ports/BookRepository";
import { AuthorService } from "../application/services/AuthorService";
import { CoverService } from "../application/services/CoverService";
import { BookConnectionService } from "../application/services/BookConnectionService";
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
import { SqliteBookConnectionRepository } from "./sqlite/SqliteBookConnectionRepository";
import { SqliteBookRepository } from "./sqlite/SqliteBookRepository";
import { SqliteLibraryRepository } from "./sqlite/SqliteLibraryRepository";

function createDatabase(): Database {
  const client = TauriDatabase.get("sqlite:bookorner.db");
  return new Database(client);
}

export function createBookRepository(): BookRepository {
  return new SqliteBookRepository(
    createDatabase(),
    (id, details, coverChange) => invoke("save_book", { id, details, coverChange }),
    (id) => invoke("delete_book", { id }),
  );
}

export function createBookService(): BookService {
  return new BookService(createBookRepository());
}

export function createBookConnectionService(): BookConnectionService {
  return new BookConnectionService(new SqliteBookConnectionRepository(createDatabase()));
}

export function createCoverService(): CoverService {
  return new CoverService(new TauriCoverStorage());
}

export function createLibraryService(): LibraryService {
  return new LibraryService(new SqliteLibraryRepository(createDatabase()));
}

export function createAuthorService(): AuthorService {
  return new AuthorService(new SqliteAuthorRepository(createDatabase(), (sourceId, targetId) =>
    invoke("merge_authors", { sourceId, targetId }),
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
