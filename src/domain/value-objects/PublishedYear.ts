import { ValidationError } from "../errors/ValidationError";

export class PublishedYear {
  private constructor(readonly value: number) {
    Object.freeze(this);
  }

  static of(value: number): PublishedYear {
    if (!Number.isInteger(value) || value < 1 || value > 9999) {
      throw new ValidationError("Published year must be a whole year from 1 to 9999.");
    }
    return new PublishedYear(value);
  }
}
