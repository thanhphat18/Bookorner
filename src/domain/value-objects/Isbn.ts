import { ValidationError } from "../errors/ValidationError";

export class Isbn {
  private constructor(readonly value: string) {
    Object.freeze(this);
  }

  static of(input: string): Isbn {
    const value = input.replace(/[\s-]/g, "").toUpperCase();

    if (/^\d{9}[\dX]$/.test(value)) {
      const sum = [...value].reduce(
        (total, digit, index) => total + (digit === "X" ? 10 : Number(digit)) * (10 - index),
        0,
      );
      if (sum % 11 === 0) return new Isbn(value);
    }

    if (/^97[89]\d{10}$/.test(value)) {
      const sum = [...value].reduce(
        (total, digit, index) => total + Number(digit) * (index % 2 === 0 ? 1 : 3),
        0,
      );
      if (sum % 10 === 0) return new Isbn(value);
    }

    throw new ValidationError("Enter a valid ISBN-10 or ISBN-13.");
  }
}
