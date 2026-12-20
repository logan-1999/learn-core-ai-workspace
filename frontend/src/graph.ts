import type { GraphTriple } from './api';

export function graphNeighborhood(nodes: string[], edges: GraphTriple[], selected: string[], depth: number) {
  const allNodes = [...new Set([...nodes, ...edges.flatMap((edge) => [edge.subject, edge.object])])];
  if (selected.length === 0) return { nodes: allNodes, edges };

  const reached = new Set(selected.filter((entity) => allNodes.includes(entity)));
  const adjacency = new Map<string, Set<string>>();
  for (const edge of edges) {
    if (!adjacency.has(edge.subject)) adjacency.set(edge.subject, new Set());
    if (!adjacency.has(edge.object)) adjacency.set(edge.object, new Set());
    adjacency.get(edge.subject)!.add(edge.object);
    adjacency.get(edge.object)!.add(edge.subject);
  }
  let frontier = [...reached];
  const hops = Number.isFinite(depth) ? Math.max(0, Math.min(5, Math.floor(depth))) : 0;
  for (let hop = 0; hop < hops && frontier.length > 0; hop++) {
    const next: string[] = [];
    for (const entity of frontier) {
      for (const neighbor of adjacency.get(entity) ?? []) {
        if (reached.has(neighbor)) continue;
        reached.add(neighbor);
        next.push(neighbor);
      }
    }
    frontier = next;
  }
  return {
    nodes: allNodes.filter((entity) => reached.has(entity)),
    edges: edges.filter((edge) => reached.has(edge.subject) && reached.has(edge.object)),
  };
}