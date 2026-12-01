import type { TagRepository } from "../../application/ports/TagRepository";
import { Tag, type TagKind } from "../../domain/entities/Tag";
import { StorageError } from "../../domain/errors/StorageError";
import type { Database } from "./Database";

interface TagRow {
  readonly id: number;
  readonly name: string;
  readonly kind: TagKind;
}

type AttachTag = (bookId: number, name: string, kind: TagKind) => Promise<Pick<TagRow, "id" | "name">>;

export class SqliteTagRepository implements TagRepository {
  constructor(private readonly database: Database, private readonly attachTag: AttachTag) {}

  async listByBookId(bookId: number): Promise<readonly Tag[]> {
    const rows = await this.database.select<TagRow>(
      "SELECT tags.id, tags.name, tags.kind FROM tags JOIN book_tags ON tags.id = book_tags.tag_id WHERE book_tags.book_id = $1 ORDER BY tags.name COLLATE NOCASE",
      [bookId],
    );
    return rows.map(({ id, name, kind }) => new Tag(id, name, kind));
  }

  async listAll(): Promise<readonly Tag[]> {
    const rows = await this.database.select<TagRow>("SELECT id, name, kind FROM tags ORDER BY name COLLATE NOCASE");
    return rows.map(({ id, name, kind }) => new Tag(id, name, kind));
  }

  async attach(bookId: number, name: string, kind: TagKind): Promise<Tag> {
    try {
      const saved = await this.attachTag(bookId, name, kind);
      return new Tag(saved.id, saved.name, kind);
    } catch (cause) {
      throw new StorageError("Could not attach the tag.", cause);
    }
  }

  async detach(bookId: number, tagId: number): Promise<void> {
    await this.database.execute("DELETE FROM book_tags WHERE book_id = $1 AND tag_id = $2", [bookId, tagId]);
  }
}
