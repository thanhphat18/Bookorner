import { ValidationError } from "../errors/ValidationError";

export class CoverPath {
  private constructor(readonly value: string) {
    Object.freeze(this);
  }

  static of(value: string): CoverPath {
    if (/[:\\\x00-\x1f]/.test(value) ||
        value.split("/").some((segment) => segment === "" || segment === "." || segment === "..")) {
      throw new ValidationError("Use a relative path inside the covers folder.");
    }
    return new CoverPath(value);
  }
}
