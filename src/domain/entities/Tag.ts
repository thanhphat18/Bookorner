import { ValidationError } from "../errors/ValidationError";

export type TagKind = "genre" | "tag";

export class Tag {
  readonly name: string;

  constructor(readonly id: number, name: string, readonly kind: TagKind = "tag") {
    this.name = name.trim();
    if (!this.name) throw new ValidationError("Enter a tag name.");
    if (kind !== "genre" && kind !== "tag") throw new ValidationError("Choose a valid tag kind.");
    Object.freeze(this);
  }
}
