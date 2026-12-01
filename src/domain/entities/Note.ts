import { ValidationError } from "../errors/ValidationError";
import { PageNumber } from "../value-objects/PageNumber";

const noteKinds = ["note", "quote", "highlight", "idea"] as const;
export type NoteKind = (typeof noteKinds)[number];

export class Note {
  readonly page: PageNumber | null;

  constructor(
    readonly id: number,
    readonly bookId: number,
    readonly content: string,
    readonly createdAt: string,
    readonly kind: NoteKind = "note",
    page: number | null = null,
  ) {
    if (!content.trim()) throw new ValidationError("Enter note content.");
    if (!noteKinds.includes(kind)) throw new ValidationError("Choose a valid note kind.");
    this.page = page === null ? null : PageNumber.of(page);
    Object.freeze(this);
  }
}
