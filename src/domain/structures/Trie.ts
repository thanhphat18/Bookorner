interface TrieNode {
  readonly children: Map<string, TrieNode>;
  terminal: boolean;
}

export class Trie {
  private readonly root: TrieNode = { children: new Map(), terminal: false };

  // O(k) time and up to O(k) space for a word of k code points.
  insert(word: string): void {
    let node = this.root;
    for (const character of word) {
      let child = node.children.get(character);
      if (!child) {
        child = { children: new Map(), terminal: false };
        node.children.set(character, child);
      }
      node = child;
    }
    node.terminal = true;
  }

  // O(p + m) time, where p is the prefix length and m is the visited subtree plus output size.
  complete(prefix: string): string[] {
    let node = this.root;
    for (const character of prefix) {
      const child = node.children.get(character);
      if (!child) return [];
      node = child;
    }

    const words: string[] = [];
    const stack = [{ node, text: prefix }];
    while (stack.length > 0) {
      const current = stack.pop()!;
      if (current.node.terminal) words.push(current.text);
      for (const [character, child] of current.node.children) {
        stack.push({ node: child, text: current.text + character });
      }
    }
    return words;
  }
}
