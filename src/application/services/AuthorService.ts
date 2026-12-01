import { Author, type AuthorInput } from "../../domain/entities/Author";
import { NotFoundError } from "../../domain/errors/NotFoundError";
import { ValidationError } from "../../domain/errors/ValidationError";
import type { AuthorProfile, AuthorRepository, AuthorSummary } from "../ports/AuthorRepository";

export class AuthorService {
  constructor(private readonly authors: AuthorRepository) {}

  list(): Promise<readonly AuthorSummary[]> {
    return this.authors.list();
  }

  async get(id: number): Promise<AuthorProfile> {
    const profile = await this.authors.findById(id);
    if (!profile) throw new NotFoundError("This author could not be found.");
    return profile;
  }

  update(id: number, input: AuthorInput): Promise<void> {
    return this.authors.update(Author.fromInput(id, input));
  }

  merge(sourceId: number, targetId: number): Promise<void> {
    if (sourceId === targetId) throw new ValidationError("Choose a different author to keep.");
    return this.authors.merge(sourceId, targetId);
  }
}
