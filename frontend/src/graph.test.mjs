import assert from 'node:assert/strict';
import test from 'node:test';
import { graphNeighborhood } from './graph.ts';

const nodes = ['Horizon', 'Northwind', 'Contoso', 'Munich', 'Seattle', 'Isolated'];
const edges = [
  { subject: 'Horizon', relation: 'made by', object: 'Northwind' },
  { subject: 'Northwind', relation: 'acquired', object: 'Contoso' },
  { subject: 'Contoso', relation: 'headquartered in', object: 'Munich' },
  { subject: 'Northwind', relation: 'headquartered in', object: 'Seattle' },
];

test('no selection shows the full graph including isolated entities', () => {
  assert.deepEqual(graphNeighborhood(nodes, edges, [], 1), { nodes, edges });
});

test('zero depth shows only selected entities', () => {
  assert.deepEqual(graphNeighborhood(nodes, edges, ['Contoso'], 0), { nodes: ['Contoso'], edges: [] });
});

test('one hop traverses incoming and outgoing relationships', () => {
  const result = graphNeighborhood(nodes, edges, ['Contoso'], 1);
  assert.deepEqual(result.nodes, ['Northwind', 'Contoso', 'Munich']);
  assert.deepEqual(result.edges, edges.slice(1, 3));
});

test('two hops reach entities beyond the first neighborhood', () => {
  const result = graphNeighborhood(nodes, edges, ['Contoso'], 2);
  assert.equal(result.nodes.length, 5);
  assert.deepEqual(result.edges, edges);
});

test('multiple selected roots combine neighborhoods', () => {
  assert.deepEqual(graphNeighborhood(nodes, edges, ['Horizon', 'Munich'], 1).nodes,
    ['Horizon', 'Northwind', 'Contoso', 'Munich']);
});

test('cycles, self relations, missing roots, and empty graphs are safe', () => {
  const cyclic = [...edges, { subject: 'Contoso', relation: 'self', object: 'Contoso' }, { subject: 'Contoso', relation: 'related', object: 'Horizon' }];
  assert.equal(graphNeighborhood(nodes, cyclic, ['Horizon'], 5).nodes.length, 5);
  assert.deepEqual(graphNeighborhood(nodes, edges, ['Missing'], 1), { nodes: [], edges: [] });
  assert.deepEqual(graphNeighborhood([], [], [], 1), { nodes: [], edges: [] });
});