import { expect, test } from "vitest";
import { AdjacencyListGraph } from "../../../src/domain/structures/AdjacencyListGraph";

test("BFS visits by distance and DFS follows a branch without revisiting a cycle", () => {
  const graph = new AdjacencyListGraph<string>();
  graph.addEdge("A", "B");
  graph.addEdge("A", "C");
  graph.addEdge("B", "D");
  graph.addEdge("D", "C");
  graph.addEdge("D", "E");
  graph.addEdge("A", "B");
  graph.addEdge("E", "E");
  graph.addVertex("F");

  expect(graph.breadthFirst("A")).toEqual(["A", "B", "C", "D", "E"]);
  expect(graph.depthFirst("A")).toEqual(["A", "B", "D", "C", "E"]);
  expect(graph.breadthFirst("F")).toEqual(["F"]);
  expect(graph.depthFirst("?")).toEqual([]);
});
