/**
 * Weapon ring, ammo, casings, and attack math.
 * Six face-locked slots sit around a pointy hex. Filling all six raises the weapon level.
 * Casings come from js/casings.json — shops and crafting read that file.
 */

import { ORE_NAMES } from './catalog.js';
import casingSheet from './casings.json';

export const WEDGE_COUNT = 6;
export const BANK_MAX = 4;
export const LEVEL_MAX = 99;
export const AMMO_DEFAULT = casingSheet.ammoDefault || 2;
export const SKIP_HOLD_MS = 1500;

/** Highlight colors aligned with the game palette (gold / ore accents). */
export const MISSILE_COLORS = {
  basic: '#e4c48a',
  zapper: '#ff5a5a',
  bomber: '#c77e00',
  piercer: '#7ef0ff',
  casing: '#7a7064',
};

export const MODEL_ORDER = ['basic', 'zapper', 'bomber', 'piercer'];

function cloneAbility(ability) {
  return ability ? { ...ability } : null;
}

export function scaleByLevel(base, level) {
  const n = Math.max(1, Math.floor(level) || 1);
  return base * (1 + 0.5 * (n - 1));
}

export function roundHalfUp(value) {
  return Math.round(value);
}

export function casingDefs() {
  return casingSheet.casings || [];
}

export function basicDef() {
  return casingSheet.basic;
}

export function casingById(id) {
  if (id === 'basic' || !id) return basicDef();
  return casingDefs().find((item) => item.id === id) || basicDef();
}

export function casingPools() {
  const pools = {};
  for (const casing of casingDefs()) {
    const rarity = String(casing.rarity).toLowerCase();
    if (!pools[rarity]) pools[rarity] = [];
    pools[rarity].push(casing.id);
  }
  return pools;
}

export function scaledCasing(id, level = 1) {
  const base = casingById(id);
  const n = Math.max(1, Math.floor(level) || 1);
  const ability = cloneAbility(base.ability);
  if (ability && typeof ability.bonus === 'number') {
    ability.bonus = roundHalfUp(scaleByLevel(ability.bonus, n));
  }
  return {
    ...base,
    level: n,
    cost: roundHalfUp(scaleByLevel(base.cost, n)),
    damage: roundHalfUp(scaleByLevel(base.damage, n)),
    shopCost: roundHalfUp(scaleByLevel(base.shopCost || base.cost, n)),
    ability,
  };
}

export function weaponName(def, oreType) {
  if (!oreType || def.id === 'basic') return def.name;
  return `${ORE_NAMES[oreType] || oreType} ${def.name}`;
}

export function makeWeapon(id = 'basic', level = 1, oreType = null, ammo = null) {
  const def = scaledCasing(id, level);
  const maxAmmo = AMMO_DEFAULT;
  const startAmmo = ammo == null ? (def.id === 'basic' ? 1 : maxAmmo) : ammo;
  return {
    id: def.id,
    level: def.level,
    oreType: def.id === 'basic' ? null : oreType,
    name: weaponName(def, oreType),
    damage: def.id === 'basic' ? def.damage : def.damage,
    cost: def.cost,
    ability: cloneAbility(def.ability),
    text: def.text,
    rarity: def.rarity,
    model: def.model ?? MODEL_ORDER.indexOf(def.id),
    ammo: Math.max(0, Math.min(maxAmmo, startAmmo)),
    maxAmmo,
  };
}

/** Basics start at 1/2 ammo. Ring level later augments basic damage in combat math. */
export function freshWeapons() {
  return {
    level: 0,
    slots: Array(WEDGE_COUNT).fill(null),
    installed: Array.from({ length: WEDGE_COUNT }, () => makeWeapon('basic', 1, null, 1)),
    bank: [],
    glowUntil: 0,
  };
}

export function weaponOf(installed) {
  if (!installed) return makeWeapon('basic', 1, null, 1);
  if (typeof installed === 'string') return makeWeapon(installed, 1, null, 1);
  return installed;
}

export function missileOf(id) {
  return scaledCasing(id);
}

export function costText(cost) {
  if (typeof cost === 'number') return `${cost} Ore (any type)`;
  return Object.entries(cost).map(([id, n]) => `${ORE_NAMES[id] || id} ${n}`).join(', ');
}

export function canAffordOreAmount(state, amount, oreType) {
  if (!oreType) return false;
  return (state.ore[oreType] || 0) >= amount;
}

export function canAffordAnyOre(state, amount) {
  return Object.keys(ORE_NAMES).some((id) => canAffordOreAmount(state, amount, id));
}

export function payOreAmount(state, amount, oreType) {
  state.ore[oreType] = (state.ore[oreType] || 0) - amount;
}

export function canAfford(state, cost) {
  if (typeof cost === 'number') return canAffordAnyOre(state, cost);
  return Object.entries(cost).every(([id, n]) => (state.ore[id] || 0) >= n);
}

export function payCost(state, cost) {
  if (typeof cost === 'number') return;
  for (const [id, n] of Object.entries(cost)) state.ore[id] = (state.ore[id] || 0) - n;
}

export function salvageOre(state, cost, oreType) {
  const gained = [];
  if (typeof cost === 'number') {
    if (!oreType || !cost) return gained;
    const back = Math.floor(cost * 0.1);
    if (!back) return gained;
    state.ore[oreType] = (state.ore[oreType] || 0) + back;
    gained.push(`${ORE_NAMES[oreType] || oreType} ${back}`);
    return gained;
  }
  for (const [id, n] of Object.entries(cost || {})) {
    const back = Math.floor(n * 0.1);
    if (!back) continue;
    state.ore[id] = (state.ore[id] || 0) + back;
    gained.push(`${ORE_NAMES[id] || id} ${back}`);
  }
  return gained;
}

export function ringReady(weapons, dice) {
  return weapons.slots.every((id) => id && dice.get(id));
}

export function weaponHasAmmo(weapon) {
  return (weapon?.ammo || 0) > 0;
}

export function anyWeaponHasAmmo(weapons) {
  return weapons.installed.some((item) => weaponHasAmmo(weaponOf(item)));
}

export function weaponBaseDamage(weapon, ringLevel = 0) {
  const w = weaponOf(weapon);
  if (w.id === 'basic') return w.damage + Math.max(0, ringLevel);
  return w.damage;
}

export function diceCountFor(weapon) {
  const w = weaponOf(weapon);
  const extra = w.ability?.type === 'extraDie' ? (w.ability.bonus || 0) : 0;
  return 1 + extra;
}

export function attackHasPair(values) {
  const counts = new Map();
  for (const value of values) counts.set(value, (counts.get(value) || 0) + 1);
  for (const n of counts.values()) if (n >= 2) return true;
  return false;
}

export function attackHasTrio(values) {
  const counts = new Map();
  for (const value of values) counts.set(value, (counts.get(value) || 0) + 1);
  for (const n of counts.values()) if (n >= 3) return true;
  return false;
}

export function abilityBonus(weapon, activatedValues) {
  const w = weaponOf(weapon);
  if (!w.ability) return 0;
  if (w.ability.type === 'pair' && attackHasPair(activatedValues)) return w.ability.bonus || 0;
  if (w.ability.type === 'trio' && attackHasTrio(activatedValues)) return w.ability.bonus || 0;
  return 0;
}

/** Damage for one activated weapon: (damage + ability) × (10 + each die). */
export function weaponAttackDamage(weapon, rolls, activatedValues, ringLevel = 0) {
  const base = weaponBaseDamage(weapon, ringLevel) + abilityBonus(weapon, activatedValues);
  return rolls.reduce((total, roll) => total + base * (10 + roll.value), 0);
}

export function attackTotal(weapons, attack) {
  const activated = attack.picked || [];
  const activatedValues = attack.rolls
    .filter((roll) => activated.includes(roll.wedge))
    .map((roll) => roll.value);
  return activated.reduce((total, wedge) => {
    const weapon = weaponOf(weapons.installed[wedge]);
    const rolls = attack.rolls.filter((roll) => roll.wedge === wedge);
    return total + weaponAttackDamage(weapon, rolls, activatedValues, weapons.level);
  }, 0);
}

export function highlightColor(weapon) {
  const w = weaponOf(weapon);
  if (!w.oreType && w.id !== 'basic') return MISSILE_COLORS.casing;
  return MISSILE_COLORS[w.id] || MISSILE_COLORS.basic;
}

function rayBorder(cx, cy, angle, w, h) {
  const dx = Math.cos(angle);
  const dy = Math.sin(angle);
  let t = Infinity;
  if (dx > 1e-6) t = Math.min(t, (w - cx) / dx);
  if (dx < -1e-6) t = Math.min(t, (0 - cx) / dx);
  if (dy > 1e-6) t = Math.min(t, (h - cy) / dy);
  if (dy < -1e-6) t = Math.min(t, (0 - cy) / dy);
  return { x: cx + dx * t, y: cy + dy * t };
}

function borderSide(point, w, h) {
  if (point.y <= 0.05) return 0;
  if (point.x >= w - 0.05) return 1;
  if (point.y >= h - 0.05) return 2;
  return 3;
}

/** Pointy-top ring in a 100×100 box. Hex width is 20. Slots run clockwise from the top. */
export function ringLayout() {
  const w = 100;
  const h = 100;
  const cx = 50;
  const cy = 50;
  const radius = 10;
  const corners = [
    { x: w, y: 0 },
    { x: w, y: h },
    { x: 0, y: h },
    { x: 0, y: 0 },
  ];
  const vertices = Array.from({ length: WEDGE_COUNT }, (_, i) => {
    const angle = (-2 * Math.PI) / 3 + i * (Math.PI / 3);
    return {
      x: cx + Math.cos(angle) * radius,
      y: cy + Math.sin(angle) * radius,
      angle,
    };
  });
  const wedges = vertices.map((vertex, i) => {
    const next = vertices[(i + 1) % WEDGE_COUNT];
    const start = rayBorder(cx, cy, vertex.angle, w, h);
    const end = rayBorder(cx, cy, next.angle, w, h);
    const points = [vertex, start];
    let side = borderSide(start, w, h);
    const stop = borderSide(end, w, h);
    let guard = 0;
    while (side !== stop && guard < 4) {
      points.push(corners[side]);
      side = (side + 1) % 4;
      guard += 1;
    }
    points.push(end, next);
    const bisector = vertex.angle + Math.PI / 6;
    const slotDist = radius * 1.9;
    const labelDist = Math.min(radius * 3.15, 40);
    return {
      face: i + 1,
      points: points.map((point) => `${point.x.toFixed(2)},${point.y.toFixed(2)}`).join(' '),
      line: { x1: vertex.x, y1: vertex.y, x2: start.x, y2: start.y },
      slot: {
        x: cx + Math.cos(bisector) * slotDist,
        y: cy + Math.sin(bisector) * slotDist,
      },
      label: {
        x: cx + Math.cos(bisector) * labelDist,
        y: cy + Math.sin(bisector) * labelDist,
      },
    };
  });
  return { radius, wedges };
}
