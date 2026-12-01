import type { Author } from "../../domain/entities/Author";

export interface AuthorRepository {
  list(): Promise<readonly Author[]>;
}
