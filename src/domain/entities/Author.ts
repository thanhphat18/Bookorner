import { ValidationError } from "../errors/ValidationError";

export class Author {
  readonly name: string;

  constructor(
    readonly id: number,
    name: string,
    readonly bio: string | null = null,
    readonly bornYear: number | null = null,
    readonly diedYear: number | null = null,
    readonly nationality: string | null = null,
  ) {
    this.name = name.trim();
    if (!this.name) throw new ValidationError("Enter an author name.");
    Object.freeze(this);
  }
}
