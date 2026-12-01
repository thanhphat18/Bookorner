import { intersection } from "./setOperations";

function tokenize(text: string): string[] {
  return text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
}

export class InvertedIndex<Id> {
  private readonly postings = new Map<string, Set<Id>>();
  private readonly documents = new Map<Id, Set<string>>();

  // Expected O(old tokens + new text length) time. Space grows per unique document-token pair.
  put(id: Id, text: string): void {
    this.remove(id);
    const terms = new Set(tokenize(text));
    this.documents.set(id, terms);
    for (const term of terms) {
      const ids = this.postings.get(term) ?? new Set<Id>();
      ids.add(id);
      this.postings.set(term, ids);
    }
  }

  // Expected O(unique terms in the document) time and O(1) auxiliary space.
  remove(id: Id): void {
    for (const term of this.documents.get(id) ?? []) {
      const ids = this.postings.get(term)!;
      ids.delete(id);
      if (ids.size === 0) this.postings.delete(term);
    }
    this.documents.delete(id);
  }

  // Exact lookups intersect postings. Prefix mode scans the vocabulary for each term.
  // For q terms, v unique tokens and at most d matching IDs per term, prefix time is O(q(v + postings visited)).
  // Query space is O(q + d), excluding input text and the index.
  search(query: string, prefix = false): Set<Id> {
    let result: Set<Id> | undefined;
    for (const term of new Set(tokenize(query))) {
      const matches = prefix ? this.prefixMatches(term) : this.postings.get(term) ?? new Set<Id>();
      result = result ? intersection(result, matches) : new Set(matches);
      if (result.size === 0) break;
    }
    return result ?? new Set();
  }

  private prefixMatches(prefix: string): Set<Id> {
    const matches = new Set<Id>();
    for (const [term, ids] of this.postings) {
      if (!term.startsWith(prefix)) continue;
      for (const id of ids) matches.add(id);
    }
    return matches;
  }
}
