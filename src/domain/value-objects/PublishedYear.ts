import { ValidationError } from "../errors/ValidationError";

export function isBookYear(value: number): boolean {
  return Number.isInteger(value) && value !== 0 && Math.abs(value) <= 9999;
}

export class PublishedYear {
  private constructor(readonly value: number) {
    Object.freeze(this);
  }

  static of(value: number): PublishedYear {
    return new PublishedYear(validateBookYear(value, "Published year (edition)"));
  }
}

export function validateBookYear(value: number, label: string): number {
  if (!isBookYear(value)) {
    throw new ValidationError(`${label} must be a whole year from -9999 to 9999, excluding zero.`);
  }
  return value;
}
