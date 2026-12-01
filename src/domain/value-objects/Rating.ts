import { ValidationError } from "../errors/ValidationError";

export class Rating {
  private constructor(readonly value: number) {
    Object.freeze(this);
  }

  static of(value: number): Rating {
    if (!Number.isInteger(value) || value < 1 || value > 5) {
      throw new ValidationError("Rating must be a whole number from 1 to 5.");
    }
    return new Rating(value);
  }
}
