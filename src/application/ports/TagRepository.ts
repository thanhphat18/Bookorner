import type { Tag, TagKind } from "../../domain/entities/Tag";

export interface TagRepository {
  listByBookId(bookId: number): Promise<readonly Tag[]>;
  listAll(): Promise<readonly Tag[]>;
  attach(bookId: number, name: string, kind: TagKind): Promise<Tag>;
  detach(bookId: number, tagId: number): Promise<void>;
}
