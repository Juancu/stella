/**
 * Flat-top hexes, odd columns shifted +0.5 in Y.
 * Vertical spacing = 1, horizontal = √3/2, radius = 1/√3.
 * Same layout as Stellar Words.
 */

export const HEX_VERT = 1;
export const HEX_HORIZ = Math.sqrt(3) / 2;
export const HEX_R = 1 / Math.sqrt(3);

export function hexCenter(col, row) {
  return {
    x: col * HEX_HORIZ,
    y: row * HEX_VERT + (col & 1 ? 0.5 : 0),
  };
}

export function hexWorldYBounds(row0, row1) {
  const top = Math.min(row0, row0 + 0.5) - HEX_R;
  const bot = Math.max(row1, row1 + 0.5) + HEX_R;
  return { minY: top, maxY: bot };
}

export function offsetToCube(col, row) {
  const x = col;
  const z = row - (col - (col & 1)) / 2;
  const y = -x - z;
  return { x, y, z };
}

export function cubeDistance(a, b) {
  return (Math.abs(a.x - b.x) + Math.abs(a.y - b.y) + Math.abs(a.z - b.z)) / 2;
}

export function hexDistance(c0, r0, c1, r1) {
  return cubeDistance(offsetToCube(c0, r0), offsetToCube(c1, r1));
}
