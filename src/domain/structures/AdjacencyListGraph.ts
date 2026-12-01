export class AdjacencyListGraph<Vertex> {
  private readonly adjacency = new Map<Vertex, Set<Vertex>>();

  addVertex(vertex: Vertex): void {
    if (!this.adjacency.has(vertex)) this.adjacency.set(vertex, new Set());
  }

  addEdge(left: Vertex, right: Vertex): void {
    this.addVertex(left);
    this.addVertex(right);
    this.adjacency.get(left)?.add(right);
    this.adjacency.get(right)?.add(left);
  }

  // Traversal takes O(V + E) time and O(V) extra space for the reachable component.
  breadthFirst(start: Vertex): Vertex[] {
    if (!this.adjacency.has(start)) return [];
    const visited = new Set([start]);
    const order = [start];
    for (let index = 0; index < order.length; index++) {
      for (const neighbor of this.adjacency.get(order[index]) ?? []) {
        if (visited.has(neighbor)) continue;
        visited.add(neighbor);
        order.push(neighbor);
      }
    }
    return order;
  }

  // Iterator frames reproduce recursive DFS order in O(V + E) time and O(V) extra space.
  depthFirst(start: Vertex): Vertex[] {
    const neighbors = this.adjacency.get(start);
    if (!neighbors) return [];
    const visited = new Set([start]);
    const order = [start];
    const stack = [neighbors.values()];
    while (stack.length) {
      const next = stack[stack.length - 1].next();
      if (next.done) {
        stack.pop();
      } else if (!visited.has(next.value)) {
        visited.add(next.value);
        order.push(next.value);
        const adjacent = this.adjacency.get(next.value);
        if (adjacent) stack.push(adjacent.values());
      }
    }
    return order;
  }
}
