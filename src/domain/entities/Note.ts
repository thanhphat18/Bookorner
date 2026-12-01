import { ValidationError } from "../errors/ValidationError";
import { PageNumber } from "../value-objects/PageNumber";

export const noteKinds = ["note", "quote", "highlight", "idea"] as const;
export type NoteKind = (typeof noteKinds)[number];

export interface NoteInput {
  readonly kind: NoteKind;
  readonly content: string;
  readonly page: number | null;
}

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
    Note.validate({ kind, content, page });
    this.page = page === null ? null : PageNumber.of(page);
    Object.freeze(this);
  }

  static validate(input: NoteInput): NoteInput {
    if (!input.content.trim()) throw new ValidationError("Enter note content.");
    if (!noteKinds.includes(input.kind)) throw new ValidationError("Choose a valid note kind.");
    if (input.page !== null) PageNumber.of(input.page);
    return input;
  }

  static restore(id: number, bookId: number, createdAt: string, input: NoteInput): Note {
    switch (input.kind) {
      case "quote": return new Quote(id, bookId, input.content, createdAt, input.page);
      case "highlight": return new Highlight(id, bookId, input.content, createdAt, input.page);
      case "idea": return new IdeaNote(id, bookId, input.content, createdAt, input.page);
      case "note": return new Note(id, bookId, input.content, createdAt, input.kind, input.page);
      default: throw new ValidationError("Choose a valid note kind.");
    }
  }

  get label(): string { return "Note"; }
  get isQuotation(): boolean { return false; }
}

export class Quote extends Note {
  constructor(id: number, bookId: number, content: string, createdAt: string, page: number | null) {
    super(id, bookId, content, createdAt, "quote", page);
  }

  override get label(): string { return "Quote"; }
  override get isQuotation(): boolean { return true; }
}

export class Highlight extends Note {
  constructor(id: number, bookId: number, content: string, createdAt: string, page: number | null) {
    super(id, bookId, content, createdAt, "highlight", page);
  }

  override get label(): string { return "Highlight"; }
}

export class IdeaNote extends Note {
  constructor(id: number, bookId: number, content: string, createdAt: string, page: number | null) {
    super(id, bookId, content, createdAt, "idea", page);
  }

  override get label(): string { return "Idea"; }
}
