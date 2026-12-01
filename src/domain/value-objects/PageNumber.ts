import { ValidationError } from "../errors/ValidationError";

export class PageNumber {
  private constructor(readonly value: number) {
    Object.freeze(this);
  }

  static of(value: number): PageNumber {
    if (!Number.isSafeInteger(value) || value < 1) {
      throw new ValidationError("Page number must be a positive whole number.");
    }
    return new PageNumber(value);
  }
}
