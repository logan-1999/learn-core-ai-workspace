import assert from 'node:assert/strict';
import test from 'node:test';
import { separateOverlappingNodes } from './layout.ts';

function assertSeparated(nodes) {
  for (const [index, first] of nodes.entries()) {
    for (const second of nodes.slice(index + 1)) {
      const overlaps = first.position.x < second.position.x + second.width
        && first.position.x + first.width > second.position.x
        && first.position.y < second.position.y + second.height
        && first.position.y + first.height > second.position.y;
      assert.equal(overlaps, false, `${first.id} overlaps ${second.id}`);
    }
  }
}

test('keeps separated layouts unchanged', () => {
  const nodes = [
    { id: 'input', position: { x: 40, y: 40 }, width: 300, height: 200 },
    { id: 'tool', position: { x: 100, y: 270 }, width: 180, height: 150 },
  ];
  assert.equal(separateOverlappingNodes(nodes), nodes);
});

test('separates enlarged inputs while preserving shared rows, columns, and data', () => {
  const nodes = Array.from({ length: 6 }, (_, row) => [
    { id: `input-${row}`, position: { x: 40, y: 40 + row * 180 }, width: 300, height: 200, data: { text: 'Saved document' } },
    { id: `chunker-${row}`, position: { x: 300, y: 40 + row * 180 }, width: 180, height: 150 },
    { id: `store-${row}`, position: { x: 560, y: 40 + row * 180 }, width: 180, height: 150 },
  ]).flat();
  const original = structuredClone(nodes);
  const result = separateOverlappingNodes(nodes);
  assertSeparated(result);
  assert.deepEqual(nodes, original);
  assert.equal(result[0].data, nodes[0].data);
  for (let row = 0; row < 6; row++) {
    assert.equal(result[row * 3].position.y, result[row * 3 + 1].position.y);
    assert.equal(result[row * 3].position.y, result[row * 3 + 2].position.y);
    assert.equal(result[row * 3 + 1].position.x, result[1].position.x);
  }
  assert.equal(separateOverlappingNodes(result), result);
});

test('clears the lower row when statistics grows after execution', () => {
  const nodes = [
    { id: 'statistics', position: { x: 460, y: 270 }, width: 360, height: 400 },
    { id: 'next-input', position: { x: 400, y: 480 }, width: 300, height: 200 },
    { id: 'next-tool', position: { x: 460, y: 710 }, width: 180, height: 150 },
  ];
  const result = separateOverlappingNodes(nodes);
  assertSeparated(result);
  assert.equal(result[2].position.y - result[1].position.y, 230);
});

test('separates coincident nodes', () => {
  const nodes = Array.from({ length: 4 }, (_, index) => ({
    id: `node-${index}`, position: { x: 0, y: 0 }, width: 300, height: 200,
  }));
  assertSeparated(separateOverlappingNodes(nodes));
});