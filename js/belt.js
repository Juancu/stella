/**
 * Belt occupants: what appears on the hex columns ahead of the ship.
 *
 * asteroid — one rock per column, starting at ASTEROID_FREE_COLS.
 *            Rocks stay at least 3 hexes apart. Level, minerals, qualifiers,
 *            and the deck are rolled here. The mesh is built by the caller.
 * The hire satellite is gone. Crew and relics are bought in the end-of-round
 * shop. ensureSatellites still knows the old spacing and is not called.
 *
 * Warnings and enemies live on state.warnings and state.enemies. A marked
 * hex is taken, so rocks and satellites skip it. Other satellite kinds
 * still register on BELT_PLACERS.
 *
 * Dig, crew, dice, and the store stay in main.js.
 */

import { hexDistance } from './hex.js';
import { MINERALS, activeMinerals } from './asteroid.js';
import { bandName, buildDeck, drawLevel, rollQualifiers, visualRarity } from './catalog.js';

export const ROW_COUNT = 5;
export const ACTIVE_COLS = 13;
export const ASTEROID_FREE_COLS = 4;
export const LOOKAHEAD = 2;
export const SATELLITE_EVERY = 8;

/** Future belt kinds. (state, cameraCol) => void */
export const BELT_PLACERS = [];

const mineralById = Object.fromEntries(MINERALS.map((m) => [m.id, m]));

export function keyOf(col, row) {
  return `${col},${row}`;
}

function shuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const t = arr[i];
    arr[i] = arr[j];
    arr[j] = t;
  }
  return arr;
}

function randSeed() {
  const buf = new Uint32Array(1);
  crypto.getRandomValues(buf);
  return buf[0];
}

function hexLuma(hex) {
  const n = Number.parseInt(hex.slice(1), 16);
  const r = ((n >> 16) & 255) / 255;
  const g = ((n >> 8) & 255) / 255;
  const b = (n & 255) / 255;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function sideMinerals(ids) {
  if (ids.length < 2) return { topMineral: ids[0], bottomMineral: ids[0] };
  const [a, b] = ids;
  if (hexLuma(mineralById[a].hex) >= hexLuma(mineralById[b].hex)) {
    return { topMineral: a, bottomMineral: b };
  }
  return { topMineral: b, bottomMineral: a };
}

function rollMinerals(rarity) {
  const ids = shuffle(activeMinerals().map((m) => m.id));
  if (rarity === 0) return [ids[0]];
  return [ids[0], ids[1]];
}

function rows() {
  return shuffle(Array.from({ length: ROW_COUNT }, (_, row) => row));
}

function cellTaken(state, col, row) {
  const key = keyOf(col, row);
  return !!(state.enemies?.has(key) || state.warnings?.has(key));
}

function canPlaceRock(state, col, row) {
  if (row < 0 || row >= ROW_COUNT) return false;
  if (cellTaken(state, col, row)) return false;
  for (const rock of state.asteroids.values()) {
    if (hexDistance(col, row, rock.col, rock.row) < 3) return false;
  }
  for (const sat of state.satellites.values()) {
    if (hexDistance(col, row, sat.col, sat.row) <= 1) return false;
  }
  return true;
}

function canPlaceSatellite(state, col, row, crewAt) {
  if (row < 0 || row >= ROW_COUNT) return false;
  const key = keyOf(col, row);
  if (state.asteroids.has(key) || state.satellites.has(key) || crewAt(col, row) || cellTaken(state, col, row)) return false;
  for (const rock of state.asteroids.values()) {
    if (hexDistance(col, row, rock.col, rock.row) <= 1) return false;
  }
  return true;
}

function spawnColumn(state, col, hooks) {
  if (col < ASTEROID_FREE_COLS || state.spawned.has(col)) return;
  state.spawned.add(col);
  for (const row of rows()) {
    if (!canPlaceRock(state, col, row)) continue;
    const pulled = drawLevel(state.levelBag);
    if (pulled.retiredNow) hooks.noteBagRetired();
    const minerals = rollMinerals(1);
    const sides = sideMinerals(minerals);
    const qualifiers = rollQualifiers();
    const deck = buildDeck(pulled.level, sides.topMineral, qualifiers, activeMinerals().map((m) => m.id));
    const rock = {
      key: keyOf(col, row),
      col,
      row,
      level: pulled.level,
      band: bandName(pulled.level),
      rarity: visualRarity(pulled.level),
      minerals,
      ...sides,
      qualifiers,
      deck,
      deckSize: deck.length,
      drawn: [],
      found: { astrium: 0, amenity: 0, cpu: 0 },
      closed: false,
      seed: randSeed(),
      facing: Math.floor(Math.random() * 6),
    };
    state.asteroids.set(rock.key, rock);
    hooks.enqueueMesh(rock);
    return;
  }
}

function ensureSatellites(state, cameraCol, hooks) {
  const last = cameraCol + ACTIVE_COLS - 1 + LOOKAHEAD;
  let guard = 0;
  while (state.nextSatCol <= last && guard < 8) {
    guard += 1;
    let placedAt = -1;
    for (let col = state.nextSatCol; col <= last + 6; col++) {
      for (const row of rows()) {
        if (!canPlaceSatellite(state, col, row, hooks.crewAt)) continue;
        const key = keyOf(col, row);
        state.satellites.set(key, {
          key,
          col,
          row,
          kind: 'hire',
          hires: hooks.rollHires(),
        });
        placedAt = col;
        break;
      }
      if (placedAt >= 0) break;
    }
    if (placedAt < 0) break;
    state.nextSatCol = placedAt + SATELLITE_EVERY;
  }
}

export function ensureSpawned(state, cameraCol, hooks) {
  const last = cameraCol + ACTIVE_COLS - 1 + LOOKAHEAD;
  for (let col = ASTEROID_FREE_COLS; col <= last; col++) spawnColumn(state, col, hooks);
  for (const place of BELT_PLACERS) place(state, cameraCol);
}
