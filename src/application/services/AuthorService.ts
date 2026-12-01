import type { Author } from "../../domain/entities/Author";
import type { AuthorRepository } from "../ports/AuthorRepository";

export class AuthorService {
  constructor(private readonly authors: AuthorRepository) {}

  list(): Promise<readonly Author[]> {
    return this.authors.list();
  }
}
