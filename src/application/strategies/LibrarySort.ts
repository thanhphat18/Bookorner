export const librarySortKeys = ["title", "author", "dateAdded", "dateFinished", "rating", "year"] as const;

export type LibrarySortKey = (typeof librarySortKeys)[number];
export type SortDirection = "asc" | "desc";

export interface LibrarySort {
  readonly key: LibrarySortKey;
  readonly direction: SortDirection;
}
