import type { TagRepository } from "../ports/TagRepository";
import { Tag, type TagKind } from "../../domain/entities/Tag";

export class TagService {
  constructor(private readonly repository: TagRepository) {}

  async list(bookId: number): Promise<{ attached: readonly Tag[]; catalog: readonly Tag[] }> {
    const [attached, catalog] = await Promise.all([this.repository.listByBookId(bookId), this.repository.listAll()]);
    return { attached, catalog };
  }

  async add(bookId: number, name: string, kind: TagKind): Promise<Tag> {
    const tag = new Tag(0, name.normalize("NFC"), kind);
    return this.repository.attach(bookId, tag.name, tag.kind);
  }

  remove(bookId: number, tagId: number): Promise<void> {
    return this.repository.detach(bookId, tagId);
  }
}
