import { levenshteinDistance } from "../../domain/structures/levenshteinDistance";
import type { AuthorSummary } from "../ports/AuthorRepository";

export function normalizeAuthorName(name: string): string {
  return name.normalize("NFKC").toLowerCase().trim().replace(/\s+/gu, " ");
}

function suggestionKey(name: string): string {
  return normalizeAuthorName(name).normalize("NFKD").replace(/[^\p{L}\p{N}]/gu, "");
}

export function searchAuthors(authors: readonly AuthorSummary[], input: string): AuthorSummary[] {
  const query = normalizeAuthorName(input);
  if (!query) return [...authors];
  const looseQuery = suggestionKey(query);
  const exact: AuthorSummary[] = [];
  const matching: AuthorSummary[] = [];
  const approximate: AuthorSummary[] = [];
  let comparisons = 0;

  for (const entry of authors) {
    const { author, exampleBooks } = entry;
    const name = normalizeAuthorName(author.name);
    const key = suggestionKey(name);
    if (name === query || (looseQuery && key === looseQuery)) exact.push(entry);
    else if (name.includes(query) || (looseQuery && key.includes(looseQuery))
      || [author.nationality, author.bio, ...exampleBooks].some((value) => value && normalizeAuthorName(value).includes(query))) {
      matching.push(entry);
    } else if (looseQuery.length >= 5 && looseQuery.length <= 80 && key.length <= 80
      && Math.abs(key.length - looseQuery.length) <= 1 && comparisons < 120) {
      comparisons++;
      if (levenshteinDistance(key, looseQuery) <= 1) approximate.push(entry);
    }
  }
  return [...exact, ...matching, ...approximate];
}

export function possibleDuplicateIds(authors: readonly AuthorSummary[]): Set<number> {
  const first = new Map<string, number>();
  const duplicates = new Set<number>();
  const candidates = authors.map(({ author }) => ({ id: author.id, key: suggestionKey(author.name) }))
    .filter(({ key }) => key !== "");
  for (const { id: candidate, key } of candidates) {
    const id = first.get(key);
    if (id === undefined) first.set(key, candidate);
    else {
      duplicates.add(id);
      duplicates.add(candidate);
    }
  }
  // Nearby spellings in this ordered list can suggest typos without an all-pairs scan.
  const sorted = candidates.filter(({ key }) => key.length >= 5 && key.length <= 80)
    .sort((left, right) => left.key < right.key ? -1 : left.key > right.key ? 1 : left.id - right.id);
  for (let i = 0; i < sorted.length; i++) {
    const left = sorted[i];
    for (let j = i + 1; j < Math.min(i + 9, sorted.length); j++) {
      const right = sorted[j];
      if (left.key !== right.key && Math.abs(left.key.length - right.key.length) <= 1
        && levenshteinDistance(left.key, right.key) <= 1) {
        duplicates.add(left.id);
        duplicates.add(right.id);
      }
    }
  }
  return duplicates;
}
