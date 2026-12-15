/**
 * Sheet rules for crew, relics, asteroid decks, and the end-of-round shop.
 * Ore ids match MINERALS in asteroid.js. ENABLE_BLACK drops Black from the active set.
 */

import { activeMinerals } from './asteroid.js';

export const ORE_IDS = activeMinerals().map((mineral) => mineral.id);

export const ORE_NAMES = Object.fromEntries(activeMinerals().map((mineral) => [mineral.id, mineral.name]));

const COMP = [
  null,
  { hazard: 1, main: 6, extra: 1, astrium: 3, amenity: 4 },
  { hazard: 1, main: 7, extra: 1, astrium: 4, amenity: 5 },
  { hazard: 2, main: 8, extra: 1, astrium: 4, amenity: 5 },
  { hazard: 2, main: 9, extra: 1, astrium: 5, amenity: 6 },
  { hazard: 3, main: 12, extra: 1, astrium: 5, amenity: 6 },
  { hazard: 3, main: 14, extra: 2, astrium: 6, amenity: 7 },
  { hazard: 4, main: 16, extra: 2, astrium: 6, amenity: 7 },
  { hazard: 4, main: 18, extra: 2, astrium: 7, amenity: 8 },
  { hazard: 5, main: 20, extra: 2, astrium: 7, amenity: 8 },
  { hazard: 6, main: 23, extra: 3, astrium: 8, amenity: 9 },
  { hazard: 7, main: 26, extra: 3, astrium: 8, amenity: 9 },
  { hazard: 8, main: 29, extra: 3, astrium: 9, amenity: 10 },
  { hazard: 9, main: 32, extra: 3, astrium: 10, amenity: 11 },
  { hazard: 10, main: 35, extra: 3, astrium: 11, amenity: 12 },
  { hazard: 12, main: 38, extra: 3, astrium: 12, amenity: 13 },
  { hazard: 14, main: 42, extra: 4, astrium: 14, amenity: 14 },
  { hazard: 16, main: 46, extra: 4, astrium: 16, amenity: 16 },
  { hazard: 18, main: 50, extra: 4, astrium: 18, amenity: 18 },
  { hazard: 20, main: 54, extra: 4, astrium: 20, amenity: 20 },
  { hazard: 22, main: 60, extra: 4, astrium: 23, amenity: 22 },
];

/** Shop slot level by amenity or CPU level. 0 hides the slot. */
export const SHOP_SLOTS = {
  A: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14],
  B: [0, 1, 2, 2, 3, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
  C: [0, 1, 1, 1, 2, 2, 3, 3, 4, 5, 6, 7, 8, 9, 10],
  D: [0, 0, 0, 0, 0, 1, 2, 2, 3, 4, 5, 6, 7, 8, 9],
  E: [0, 0, 0, 0, 0, 0, 0, 0, 1, 2, 4, 5, 6, 7, 8],
  F: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 2, 4, 5, 6, 7],
};

/** Chance a slot of this level stops on the rarity, checked from the top. */
export const RARITY_ODDS = {
  legendary: [0, 0, 0, 0, 0, 0, 0, 1, 3, 6, 10, 12, 14, 17, 20],
  epic: [0, 0, 0, 0, 0, 0, 2, 4, 6, 10, 15, 20, 25, 30, 35],
  rare: [0, 0, 0, 0, 2, 4, 8, 10, 15, 20, 25, 30, 35, 40, 50],
  uncommon: [0, 0, 10, 20, 30, 40, 50, 55, 60, 65, 70, 75, 80, 85, 90],
  common: [0, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100],
};

const RARITY_WALK = ['legendary', 'epic', 'rare', 'uncommon', 'common'];

/** Open shop columns for an Amenity or CPU level. 0 on the sheet hides the column. */
export function shopColumns(trackLevel) {
  const level = Math.max(1, Math.min(14, Math.floor(trackLevel) || 1));
  const columns = [];
  for (const id of ['A', 'B', 'C', 'D', 'E', 'F']) {
    const slotLevel = SHOP_SLOTS[id][level] || 0;
    if (slotLevel > 0) columns.push({ id, level: slotLevel });
  }
  return columns;
}

/**
 * Walk Legendary down to Common and stop at the first hit.
 * An empty pool falls through to the next rarity.
 */
export function rollShopRarity(slotLevel, pools) {
  const level = Math.max(1, Math.min(14, Math.floor(slotLevel) || 1));
  for (const rarity of RARITY_WALK) {
    const pool = pools[rarity];
    if (!pool || !pool.length) continue;
    const chance = RARITY_ODDS[rarity][level] || 0;
    if (Math.random() * 100 < chance) return pool[Math.floor(Math.random() * pool.length)];
  }
  const common = pools.common || [];
  return common.length ? common[Math.floor(Math.random() * common.length)] : null;
}

const QUALIFIERS = ['rich', 'prismatic', 'hazardous', 'habitat', 'silicate'];

export function roundHalfUp(value) {
  return Math.round(value);
}

export function trackNeed(level) {
  let need = 6;
  for (let i = 1; i < level; i++) need = Math.ceil(need * 1.2);
  return need;
}

export function grantTrack(track, amount) {
  const levels = [];
  track.points += amount;
  let need = trackNeed(track.level);
  while (track.points >= need) {
    track.points -= need;
    track.level += 1;
    levels.push(track.level);
    need = trackNeed(track.level);
  }
  return levels;
}

export function freshLevelBag() {
  const tokens = [];
  for (const level of [1, 2, 3]) {
    for (let i = 0; i < 5; i++) tokens.push(level);
  }
  return { tokens, next: 4, retired: false };
}

export function drawLevel(bag) {
  let retiredNow = false;
  if (!bag.retired && bag.tokens.length <= 6 && bag.next <= 19) {
    const level = bag.next;
    bag.next += 1;
    for (let i = 0; i < 4; i++) bag.tokens.push(level);
    if (level === 19) {
      bag.retired = true;
      retiredNow = true;
    }
  }
  if (bag.retired) return { level: 18 + Math.floor(Math.random() * 3), retiredNow };
  const index = Math.floor(Math.random() * bag.tokens.length);
  return { level: bag.tokens.splice(index, 1)[0], retiredNow: false };
}

export function bandName(level) {
  if (level <= 4) return 'Common';
  if (level <= 9) return 'Uncommon';
  if (level <= 15) return 'Rare';
  return 'Epic';
}

export function visualRarity(level) {
  if (level <= 4) return 0;
  if (level <= 9) return 2;
  if (level <= 15) return 5;
  return 7;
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

export function rollQualifiers() {
  const triples = [];
  for (let i = 0; i < QUALIFIERS.length; i++) {
    for (let j = i + 1; j < QUALIFIERS.length; j++) {
      for (let k = j + 1; k < QUALIFIERS.length; k++) {
        const triple = [QUALIFIERS[i], QUALIFIERS[j], QUALIFIERS[k]];
        if (triple.includes('rich') && triple.includes('hazardous')) continue;
        triples.push(triple);
      }
    }
  }
  return triples[Math.floor(Math.random() * triples.length)].slice();
}

export function qualifierLabel(id) {
  return id.charAt(0).toUpperCase() + id.slice(1);
}

function pushCards(deck, count, make) {
  for (let i = 0; i < count; i++) deck.push(make());
}

export function buildDeck(level, topMineral, qualifiers, mineralIds = ORE_IDS) {
  const row = COMP[Math.max(1, Math.min(20, level))];
  const tags = new Set(qualifiers);
  let astrium = row.astrium;
  const prismatic = tags.has('prismatic');
  if (tags.has('rich')) astrium = roundHalfUp(astrium * 1.5);
  const hazardBonus = tags.has('hazardous') ? roundHalfUp(row.hazard * 0.5) : 0;
  const deck = [];
  pushCards(deck, row.hazard, () => ({ kind: 'hazard', astrium: 0 }));
  pushCards(deck, hazardBonus, () => ({ kind: 'hazard', astrium: 0.5 }));
  if (prismatic) {
    const replaced = Math.floor(row.main / 2);
    const pool = mineralIds.filter((id) => id !== topMineral);
    pushCards(deck, row.main - replaced, () => ({ kind: 'ore', main: true, value: 2 }));
    pushCards(deck, replaced, () => ({
      kind: 'ore',
      main: false,
      mineral: pool[Math.floor(Math.random() * pool.length)] || topMineral,
      value: 2,
    }));
  } else {
    pushCards(deck, row.main, () => ({ kind: 'ore', main: true, value: 1 }));
  }
  pushCards(deck, astrium, () => ({
    kind: 'astrium',
    value: tags.has('rich') && Math.random() < 0.2 ? 1 : 0.5,
  }));
  if (tags.has('habitat')) {
    pushCards(deck, row.amenity, () => ({ kind: 'amenity', value: 1 }));
  }
  if (tags.has('silicate')) {
    pushCards(deck, row.amenity, () => ({ kind: 'cpu', value: 1 }));
  }
  return shuffle(deck);
}

export function pullCards(rock, side, quota, mods = {}) {
  const shown = [];
  const ore = new Map();
  let damage = 0;
  let got = 0;
  const primary = side === 'bottom' ? rock.bottomMineral : rock.topMineral;
  const other = side === 'bottom' ? rock.topMineral : rock.bottomMineral;
  while (got < quota && rock.deck.length) {
    const card = rock.deck.pop();
    if (card.kind === 'hazard') {
      damage += 1;
      if (card.astrium) rock.found.astrium += card.astrium;
      shown.push({ kind: 'hazard', astrium: card.astrium || 0 });
      continue;
    }
    got += 1;
    if (card.kind === 'ore') {
      let mineral = card.mineral;
      let flipped = false;
      if (card.main) {
        flipped = Math.random() < 0.2;
        mineral = flipped ? other : primary;
      }
      let value = card.value;
      if (mods.analyze === mineral) value *= 2;
      if (mods.experts && mods.experts.has(mineral)) value *= 2;
      ore.set(mineral, (ore.get(mineral) || 0) + value);
      shown.push({ kind: 'ore', mineral, value, flipped });
    } else if (card.kind === 'astrium') {
      rock.found.astrium += card.value;
      shown.push({ kind: 'astrium', value: card.value });
    } else if (card.kind === 'amenity' || card.kind === 'cpu') {
      rock.found[card.kind] += card.value;
      shown.push({ kind: card.kind, value: card.value });
    }
  }
  return {
    shown,
    ore: [...ore.entries()].map(([mineral, value]) => ({ mineral, value })),
    damage,
    got,
  };
}

function crewId(name) {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, '');
}

function glyphOf(name) {
  const parts = name.split(' ');
  if (parts.length === 1) return parts[0].slice(0, 1).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

function parseActive(active) {
  const counter = /^\((\d+)\)$/.exec(active);
  if (counter) return { pattern: 'counter', threshold: Number(counter[1]), slots: 1, faces: null };
  const exact = /^(\d+)-(\d+)$/.exec(active);
  if (exact) return { pattern: 'exact', threshold: 0, slots: 2, faces: [Number(exact[1]), Number(exact[2])] };
  const table = {
    'X-X': { pattern: 'pair', slots: 2 },
    'X-X-X': { pattern: 'triple', slots: 3 },
    'A..B': { pattern: 'straight', slots: 2 },
    'A..B..C': { pattern: 'straight', slots: 3 },
    'Low-Low': { pattern: 'low', slots: 2 },
    'High-High': { pattern: 'high', slots: 2 },
    'Low-High': { pattern: 'lowhigh', slots: 2 },
    'Low-Mid': { pattern: 'lowmid', slots: 2 },
    'Mid-Mid': { pattern: 'mid', slots: 2 },
    'Low-Mid-High': { pattern: 'lowmidhigh', slots: 3 },
    'Odd-Odd': { pattern: 'odd', slots: 2 },
  };
  return { ...table[active], threshold: 0, faces: null };
}

const CREW_ROWS = [
  ['Base', 'Driller', 3, 'Digs on deploy', 'X-X', 3, 5, { deployDig: true, types: ['Blaster'] }],
  ['Base', 'Supplier', 2, 'Adjacent allies +1 power', 'A..B', 2, 3, { aura: { kind: 'adjacent', amount: 1, stat: 'power' }, types: ['Med', 'Conn'] }],
  ['Base', 'Engineer', 1, 'On a satellite, draw a card', 'Odd-Odd', 2, 1, { onSatellite: true, types: ['Tech'] }],
  ['Base', 'Scout', 1, 'Deploy - Scout within range 2.', 'Low-Low', 2, 1, { deployRange: 2, types: ['Recon'] }],
  ['Common', 'Laser Expert', 3, 'Digs a star line', 'High-High', 3, 5, { digMode: 'star', types: ['Blaster', 'Tech'] }],
  ['Common', 'Depth Blaster', 3, 'First dig is doubled', 'X-X-X', 3, 5, { doubleFirst: true, types: ['Blaster'] }],
  ['Common', 'Star Scout', 2, 'Star scan on deploy', 'A..B', 2, 3, { deployStarScan: true, types: ['Recon', 'Conn'] }],
  ['Common', 'Rush Coordinator', 3, 'Allies you play get +1 power', '(10)', 3, 5, { playPower: true, types: ['Conn'] }],
  ['Common', 'Big Boomer', 2, 'Discard on activate', 'Low-High', 6, 3, { activateDiscard: true, types: ['Blaster'] }],
  ['Uncommon', 'Percutor', 2, 'x3 power', '(8)', 1, 3, { selfStat: { amount: 1, stat: 'x3' }, types: ['Blaster'] }],
  ['Uncommon', 'Finisher', 4, 'Digs when you Extract', 'X-X-X', 5, 8, { extractDig: true, types: ['Blaster', 'Conn'] }],
  ['Uncommon', 'Astrium Collector', 3, '+1 Astrium on activate', 'X-X-X', 2, 5, { activateAstrium: 1, types: ['Cargo'] }],
  ['Rare', 'Star Commander', 4, 'Star allies +2 power', 'A..B..C', 3, 7, { aura: { kind: 'star', amount: 2, stat: 'power' }, types: ['Conn', 'Blaster'] }],
  ['Rare', 'Star Lieutenant', 4, 'Star allies dig', 'Low-Mid-High', 3, 7, { allyDig: true, types: ['Conn', 'Recon'] }],
  ['Epic', 'Hero Digger', 4, '+1 power on activate', '5-6', 6, 7, { gainPower: true, types: ['Blaster'] }],
  ['Epic', 'Hero Fighter', 4, '+1 Shield on activate', 'Low-High', 5, 7, { activateShield: 1, types: ['Blaster', 'Med'] }],
  ['Epic', 'Hero Scout', 3, 'Asteroids stay scanned', '1-2', 4, 5, { alwaysScan: true, types: ['Recon'] }],
  ['Epic', 'Hero Scanner', 3, 'Scans on deploy', '2-3', 4, 5, { deployScan: true, types: ['Recon', 'Tech'] }],
  ['Legendary', 'Galactic Traveler', 3, 'Draw and +1 Astrium', '2-4', 3, 5, { activateDraw: true, activateAstrium: 1, types: ['Cargo', 'Recon'] }],
];

const ORE_ROWS = [
  ['Common', 'Scout', 2, (ore) => `On ${ore}: +1 power this dig`, 'Low-Mid', 2, 3, { oreScout: true, types: ['Recon'] }],
  ['Uncommon', 'Digger', 2, (ore) => `On ${ore}: +1 Drill`, '5-5', 5, 3, { oreDrill: true, types: ['Blaster'] }],
  ['Rare', 'Analyzer', 1, (ore) => `On ${ore}: double that ore this dig`, 'Mid-Mid', 3, 4, { oreAnalyzer: true, types: ['Tech', 'Recon'] }],
  ['Legendary', 'Expert', 3, (ore) => `${ore} ore is doubled`, 'Low-High', 4, 5, { oreExpert: true, types: ['Tech', 'Cargo'] }],
];

function makeDef(rarity, name, cost, ability, active, base, hp, flags, ore) {
  const id = crewId(name);
  const { types = [], ...rest } = flags || {};
  return [id, {
    id,
    rarity: rarity.toLowerCase(),
    name,
    cost,
    ability,
    active,
    base,
    hp,
    ore: ore || null,
    glyph: glyphOf(name),
    types: [...types],
    ...parseActive(active),
    ...rest,
  }];
}

const entries = CREW_ROWS.map((row) => makeDef(...row));
for (const [rarity, title, cost, abilityOf, active, base, hp, flags] of ORE_ROWS) {
  for (const ore of ORE_IDS) {
    const oreName = ORE_NAMES[ore];
    entries.push(makeDef(rarity, `${oreName} ${title}`, cost, abilityOf(oreName), active, base, hp, flags, ore));
  }
}

export const DEFS = Object.fromEntries(entries);
export const DEF_ORDER = entries.map(([id]) => id);

const RELIC_ROWS = [
  ['Common', 2, 'Engine Chip', 'You get an extra dice.', '⚙️', 'dice'],
  ['Common', 3, 'Quantum Tumbler', 'Your first reroll each round is free.', '🎲', 'reroll'],
  ['Common', 4, "Explorer's Flag", 'The first crew on an asteroid costs 1 less Energy.', '🚩', 'empty'],
  ['Common', 4, 'Shooter', 'Shields +1', '🛡️', 'shield'],
  ['Common', 3, 'Crew Chip', '+1 Hand Size', '🛏️', 'hand'],
  ['Common', 3, 'Energy Enhancer', 'Your first deploy costs 1 Energy less.', '🔋', 'energy'],
  ['Uncommon', 3, 'Power Drink', 'Crew deploy with +1 power', '🥤', 'power'],
  ['Uncommon', 4, 'Power Bar', 'Crew deploy with +1 power', '🍫', 'power'],
  ['Uncommon', 5, 'Muscle Servos', 'Crew deploy with x2 power', '💪', 'x2'],
  ['Rare', 5, 'Tachyon Resonator', 'You have +1 Drill.', '💠', 'drill'],
  ['Rare', 4, 'Warhead Compressor', 'One missile per side has +1 to its die.', '💥', 'warhead'],
  ['Epic', 5, 'Rock Percolator', 'On Extract, Dig 5.', '🪨', 'percolator'],
  ['Legendary', 6, 'Super Booster', 'Shields +3', '🔰', 'shield3'],
];

export const RELICS = Object.fromEntries(RELIC_ROWS.map(([rarity, cost, name, effect, emoji, grant]) => [crewId(name), {
  rarity,
  cost,
  name,
  effect,
  emoji,
  grant,
}]));
