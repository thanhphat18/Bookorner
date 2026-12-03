import { Author, type AuthorInput } from "../../domain/entities/Author";
import { NotFoundError } from "../../domain/errors/NotFoundError";
import { ValidationError } from "../../domain/errors/ValidationError";
import type { AuthorProfile, AuthorProfileChoices, AuthorRepository, AuthorSummary } from "../ports/AuthorRepository";

function revision(profile: AuthorProfile) {
  return { id: profile.author.id, revision: profile.revision };
}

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

  merge(source: AuthorProfile, target: AuthorProfile, choices: AuthorProfileChoices): Promise<void> {
    if (source.author.id === target.author.id) throw new ValidationError("Choose a different author to keep.");
    return this.authors.apply({ kind: "merge", source: revision(source), target: revision(target), choices });
  }

  delete(source: AuthorProfile, target: AuthorProfile | null): Promise<void> {
    if (source.author.id === target?.author.id) throw new ValidationError("Choose a different author for reassignment.");
    return this.authors.apply({ kind: "delete", source: revision(source), target: target ? revision(target) : null });
  }
}
