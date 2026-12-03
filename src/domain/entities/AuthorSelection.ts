import { Author } from "./Author";
import { ValidationError } from "../errors/ValidationError";

export interface AuthorDetails {
  readonly name: string;
  readonly bio: string | null;
  readonly nationality: string | null;
  readonly bornYear: number | null;
  readonly diedYear: number | null;
}

export type AuthorSelection =
  | { readonly kind: "existing"; readonly id: number }
  | { readonly kind: "new"; readonly profile: AuthorDetails; readonly batchKey?: string };

export function validateAuthorSelections(selections: readonly AuthorSelection[]): readonly AuthorSelection[] {
  const selected = new Set<number>();
  return Object.freeze(selections.flatMap((selection): AuthorSelection[] => {
    if (selection.kind === "existing") {
      if (!Number.isSafeInteger(selection.id) || selection.id < 1) {
        throw new ValidationError("Choose a saved author.");
      }
      if (selected.has(selection.id)) return [];
      selected.add(selection.id);
      return [Object.freeze({ ...selection })];
    }

    const { name, bio, nationality, bornYear, diedYear } = selection.profile;
    const profile = Author.fromInput(1, {
      name, bio: bio ?? "", nationality: nationality ?? "",
      bornYear: String(bornYear ?? ""), diedYear: String(diedYear ?? ""),
    });
    return [Object.freeze({ kind: "new", batchKey: selection.batchKey, profile: Object.freeze({
      name: profile.name, bio: profile.bio, nationality: profile.nationality,
      bornYear: profile.bornYear, diedYear: profile.diedYear,
    }) })];
  }));
}
