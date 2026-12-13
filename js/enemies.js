/**
 * Warnings and raiders. A warning marks an empty hex; the next round it is an enemy.
 * One HP bar with markings at 25 / 50 / 75. Crossing a live marking stuns; under 25% flees.
 */

import { hexCenter, hexDistance } from './hex.js';
import { ACTIVE_COLS, ROW_COUNT, keyOf } from './belt.js';

const EVEN_NEIGHBORS = [[1, 0], [1, -1], [0, -1], [-1, -1], [-1, 0], [0, 1]];
const ODD_NEIGHBORS = [[1, 1], [1, 0], [0, -1], [-1, 0], [-1, 1], [0, 1]];

export const HP_MARKS = [25, 50, 75];

export function neighborsOf(col, row) {
  const deltas = col & 1 ? ODD_NEIGHBORS : EVEN_NEIGHBORS;
  return deltas.map(([dc, dr]) => ({ col: col + dc, row: row + dr }));
}

export function enemyMaxHp(index) {
  return 400 * Math.max(1, index);
}

export function freshMarkings() {
  return { 25: true, 50: true, 75: true };
}

export function makeRaider(col, row, uid, index = 1) {
  const maxHp = enemyMaxHp(index);
  return {
    key: keyOf(col, row),
    uid,
    col,
    row,
    name: 'Raider',
    level: index,
    index,
    model: (index - 1) % 10,
    hp: maxHp,
    maxHp,
    markings: freshMarkings(),
    attack: 2,
  };
}

export function hexHeld(state, col, row) {
  const key = keyOf(col, row);
  if (state.asteroids.has(key) || state.satellites.has(key)) return true;
  if (state.enemies?.has(key) || state.warnings?.has(key)) return true;
  return false;
}

function nearAsteroid(state, col, row) {
  for (const rock of state.asteroids.values()) {
    if (hexDistance(col, row, rock.col, rock.row) <= 1) return true;
  }
  return false;
}

/** Empty hexes that are not next to an asteroid (and not held by crew/threats). */
function emptyCells(state, crewAt) {
  const cells = [];
  const last = state.cameraCol + ACTIVE_COLS - 1;
  for (let col = last; col >= state.cameraCol; col--) {
    const open = [];
    for (let row = 0; row < ROW_COUNT; row++) {
      if (crewAt(col, row) || hexHeld(state, col, row)) continue;
      if (nearAsteroid(state, col, row)) continue;
      open.push({ col, row });
    }
    if (open.length) cells.push(open);
  }
  return cells;
}

/** Prefer the rightmost column that still has an empty hex. */
export function placeWarning(state, crewAt) {
  const columns = emptyCells(state, crewAt);
  if (!columns.length) return null;
  const open = columns[0];
  const cell = open[Math.floor(Math.random() * open.length)];
  const warning = { key: keyOf(cell.col, cell.row), col: cell.col, row: cell.row };
  state.warnings.set(warning.key, warning);
  return warning;
}

export function promoteWarnings(state, nextUid) {
  const born = [];
  for (const warning of [...state.warnings.values()]) {
    state.warnings.delete(warning.key);
    if (state.enemies.has(warning.key)) continue;
    state.enemyIndex = (state.enemyIndex || 0) + 1;
    const enemy = makeRaider(warning.col, warning.row, nextUid(), state.enemyIndex);
    state.enemies.set(enemy.key, enemy);
    born.push(enemy);
  }
  return born;
}

export function pruneBoard(state, minCol) {
  for (const [key, enemy] of [...state.enemies.entries()]) {
    if (enemy.col < minCol) state.enemies.delete(key);
  }
  for (const [key, warning] of [...state.warnings.entries()]) {
    if (warning.col < minCol) state.warnings.delete(key);
  }
}

export function strikeEnemy(enemy, amount) {
  enemy.hp = Math.max(0, enemy.hp - Math.max(0, amount));
  if (enemy.hp <= 0) return 'destroy';
  return 'hit';
}

/**
 * End-of-round shots. Under 25% HP flees. Otherwise the lowest live marking
 * still above current HP disables and stuns. No live marking above HP → fires.
 */
export function volleyTargets(state, minCol) {
  const shots = [];
  for (const enemy of state.enemies.values()) {
    if (enemy.col < minCol) continue;
    const pct = enemy.maxHp > 0 ? (enemy.hp / enemy.maxHp) * 100 : 0;
    if (pct < 25) {
      shots.push({ enemy, flee: true });
      continue;
    }
    const mark = HP_MARKS.find((threshold) => enemy.markings[threshold] && pct < threshold);
    if (mark != null) {
      enemy.markings[mark] = false;
      shots.push({ enemy, stunned: true, mark });
      continue;
    }
    shots.push({ enemy, damage: enemy.attack });
  }
  return shots;
}

/** Clockwise from north: top, top-right, bottom-right, bottom, bottom-left, top-left. */
export function wedgesAround(col, row) {
  const origin = hexCenter(col, row);
  return neighborsOf(col, row)
    .filter((cell) => cell.row >= 0 && cell.row < ROW_COUNT)
    .map((cell) => {
      const center = hexCenter(cell.col, cell.row);
      const ang = Math.atan2(center.y - origin.y, center.x - origin.x);
      let rel = ang - (-Math.PI / 2);
      if (rel < 0) rel += Math.PI * 2;
      return { ...cell, rel };
    })
    .sort((a, b) => a.rel - b.rel)
    .map((cell, wedge) => ({ col: cell.col, row: cell.row, wedge }));
}
