import { ValidationError } from "../errors/ValidationError";

export interface AuthorInput {
  readonly name: string;
  readonly bio: string;
  readonly bornYear: string;
  readonly diedYear: string;
  readonly nationality: string;
}

function optionalYear(value: string): number | null {
  const text = value.trim();
  if (!text) return null;
  const year = Number(text);
  if (!/^-?\d{1,4}$/.test(text) || year === 0) {
    throw new ValidationError("Enter a year from 9999 BCE to 9999 CE, using a minus sign for BCE.");
  }
  return year;
}

export class Author {
  readonly name: string;

  static fromInput(id: number, input: AuthorInput): Author {
    const born = optionalYear(input.bornYear);
    const died = optionalYear(input.diedYear);
    if (born !== null && died !== null && died < born) {
      throw new ValidationError("Death year must be the same as or later than birth year.");
    }
    return new Author(id, input.name, input.bio.trim() || null, born, died, input.nationality.trim() || null);
  }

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
