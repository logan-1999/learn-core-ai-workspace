interface LayoutNode {
  position: { x: number; y: number };
  width?: number;
  height?: number;
}

export function separateOverlappingNodes<NodeType extends LayoutNode>(nodes: NodeType[], gap = 32): NodeType[] {
  let result = nodes;
  for (let firstIndex = 0; firstIndex < result.length; firstIndex++) {
    for (let secondIndex = firstIndex + 1; secondIndex < result.length; secondIndex++) {
      const first = result[firstIndex];
      const second = result[secondIndex];
      const overlaps = first.position.x < second.position.x + (second.width ?? 180)
        && first.position.x + (first.width ?? 180) > second.position.x
        && first.position.y < second.position.y + (second.height ?? 150)
        && first.position.y + (first.height ?? 150) > second.position.y;
      if (!overlaps) continue;

      const left = first.position.x <= second.position.x ? first : second;
      const right = left === first ? second : first;
      const top = first.position.y <= second.position.y ? first : second;
      const bottom = top === first ? second : first;
      const shiftX = left.position.x + (left.width ?? 180) + gap - right.position.x;
      const shiftY = top.position.y + (top.height ?? 150) + gap - bottom.position.y;
      const axis = first.position.x === second.position.x ? 'y'
        : first.position.y === second.position.y ? 'x'
        : shiftX <= shiftY ? 'x' : 'y';
      const moving = axis === 'x' ? right : bottom;
      const fixed = axis === 'x' ? left : top;
      const boundary = moving.position[axis];
      const shift = axis === 'x' ? shiftX : shiftY;
      result = result.map((node) => node !== fixed && node.position[axis] >= boundary
        ? { ...node, position: { ...node.position, [axis]: node.position[axis] + shift } }
        : node);
    }
  }
  return result;
}