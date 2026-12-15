/**
 * Stella — the ship is the viewport. Asteroids are field meshes on a hex belt.
 * Digging draws cards from the asteroid deck. Ore is paid at once.
 * Extract spends Drill points on the other cards. Dice are the five main dice.
 */

import * as THREE from 'three';
import { HEX_HORIZ, HEX_VERT, HEX_R, hexCenter, hexWorldYBounds, hexDistance } from './hex.js';
import {
  ROW_COUNT,
  ACTIVE_COLS,
  SATELLITE_EVERY,
  keyOf,
  ensureSpawned as placeBelt,
} from './belt.js';
import {
  FIELD_PARAMS,
  MINERALS,
  activeMinerals,
  createAsteroid,
  variedStretch,
  variedMotion,
  paintSides,
  disposeAsteroid,
} from './asteroid.js';
import { createBubbleLayer } from './head-sphere.js';
import {
  DEFS,
  DEF_ORDER,
  RELICS,
  ORE_NAMES,
  freshLevelBag,
  grantTrack,
  pullCards,
  qualifierLabel,
  trackNeed,
} from './catalog.js';
import { HP_MARKS, hexHeld, placeWarning, promoteWarnings, pruneBoard, strikeEnemy, volleyTargets, wedgesAround } from './enemies.js';
import {
  AMMO_DEFAULT,
  BANK_MAX,
  LEVEL_MAX,
  SKIP_HOLD_MS,
  attackHasPair,
  attackHasTrio,
  attackTotal,
  canAfford,
  canAffordOreAmount,
  casingDefs,
  costText,
  diceCountFor,
  freshWeapons,
  highlightColor,
  makeWeapon,
  payOreAmount,
  ringLayout,
  ringReady,
  salvageOre,
  scaledCasing,
  weaponBaseDamage,
  weaponHasAmmo,
  weaponOf,
  anyWeaponHasAmmo,
} from './weapons.js';
import { ensureShipIcons, missileIcon } from './ship-models.js';
import { gemIconHtml, typeIconsHtml, typeSlotsHtml, typeIconUrl, TYPE_ICON_PX } from './space-icons.js';
import starSheet from '../pixel-stars.json';
import { createNebula } from './nebula.js';
import { createStarField } from './stars.js';
import {
  rollFace,
  makeDie as makeDieRecord,
  straightFaces,
  patternOk,
  slotAccepts as slotAcceptsDie,
} from './dice.js';
import {
  stockShop as buildShop,
  buyShop as purchaseShop,
  retireCrew as retireCrewCard,
  shopThisRound as isShopRound,
  shopWaitText as shopWaitLabel,
} from './shop.js';
import { createPebbleFx } from './pebbles.js';
import { createRaiderView } from './raiders.js';
import {
  DEBUG,
  MAX_ENERGY,
  HAND_MAX,
  CARGO_SLOTS,
  RARITIES,
  CRYSTAL_COUNTS,
  CREW,
  CARD_INK,
  BODY_SRC,
  SPRITE_W,
  SPRITE_H,
  GRAB_X,
  GRAB_Y,
  AXIS_X,
  AXIS_Y,
  HEAD_TOP,
  BLINK_EVERY,
  BLINK_HOLD,
  BODY_MAX_TILT,
  BODY_SPRING,
  BODY_DAMPING,
  BODY_SWAY,
  HELMET,
  PATTERN_HINT,
  SLOT_LABELS,
  PIP_CELLS,
} from './constants.js';

window.__stellaBooted = true;


const mineralById = Object.fromEntries(MINERALS.map((m) => [m.id, m]));
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

const titleScreen = document.getElementById('titleScreen');
const gameScreen = document.getElementById('gameScreen');
const viewEl = document.getElementById('view');
const dialogEl = document.getElementById('dialog');
const focusInfo = document.getElementById('focusInfo');
const focusNav = document.getElementById('focusNav');
const focusBack = document.getElementById('focusBack');
const handEl = document.getElementById('hand');
const diceBarEl = document.getElementById('diceBar');
const zoneEls = {
  main: document.getElementById('diceMain'),
};
const DICE_BAR = 0;
const ghostEl = document.getElementById('ghost');
const surveyEl = document.getElementById('survey');
const btnEnd = document.getElementById('btnEnd');
const MUSIC_ON = false;
const theme = new Audio(encodeURI('sound/Brave Space Explorers.mp3'));
theme.loop = true;
theme.volume = 0.275;

function playTheme() {
  if (!MUSIC_ON) {
    theme.pause();
    return;
  }
  theme.play().catch(() => {});
}

const NUM_FONT = '"Press Start 2P", system-ui';

function numFont(px) {
  return `400 ${px}px ${NUM_FONT}`;
}

document.fonts.load('400 16px "Press Start 2P"').catch(() => {});

const webgl = document.createElement('canvas');
webgl.id = 'webgl';
const overlay = document.createElement('canvas');
overlay.id = 'overlay';
viewEl.insertBefore(webgl, viewEl.firstChild);
viewEl.insertBefore(overlay, surveyEl);

const octx = overlay.getContext('2d');
const renderer = new THREE.WebGLRenderer({
  canvas: webgl,
  antialias: true,
  alpha: true,
  powerPreference: 'high-performance',
});
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = FIELD_PARAMS.exposure;
renderer.setClearColor(0x000000, 0);

const scene = new THREE.Scene();
const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 80);
camera.position.set(0, 0, 40);
camera.lookAt(0, 0, 0);

const rockMaterial = new THREE.MeshStandardMaterial({
  vertexColors: true,
  roughness: FIELD_PARAMS.roughness,
  metalness: FIELD_PARAMS.metalness,
});

const sun = new THREE.DirectionalLight(FIELD_PARAMS.sunColor, FIELD_PARAMS.sunIntensity);
const fill = new THREE.AmbientLight(FIELD_PARAMS.fillColor, FIELD_PARAMS.fillIntensity);
const rim = new THREE.DirectionalLight(FIELD_PARAMS.rimColor, FIELD_PARAMS.rimIntensity);
scene.add(sun, sun.target, fill, rim, rim.target);

const starField = createStarField({
  HEX_HORIZ,
  HEX_VERT,
  starSheet,
  reduceMotion,
  getView: () => view,
  getCamera: () => camera,
});
const starScene = starField.scene;
const starCamera = starField.camera;
function stepStars() {
  starField.step();
}

const nebula = createNebula();

const raiders = createRaiderView({ scene, reduceMotion });
const pebbleFx = createPebbleFx({ reduceMotion, viewEl });

const HIDDEN_ROCK = '#3e4450';

function syncRockPaint(mesh, rock) {
  if (!mesh || !rock) return;
  const look = rockLook(rock);
  mesh.traverse((obj) => {
    if (!obj.isMesh || !obj.userData.isCrystal || obj.userData.trueColor) return;
    obj.userData.trueColor = obj.material.color.clone();
    obj.userData.trueAttenuation = obj.material.attenuationColor.clone();
    obj.userData.trueTransmission = obj.material.transmission;
    obj.userData.trueOpacity = obj.material.opacity;
  });
  if (mesh.userData.shown === look.key) return;
  mesh.userData.shown = look.key;
  paintSides(mesh, look.top, look.bottom);
  const grey = new THREE.Color(HIDDEN_ROCK);
  mesh.traverse((obj) => {
    if (!obj.isMesh || !obj.userData.isCrystal) return;
    if (look.scouted) {
      obj.material.color.copy(obj.userData.trueColor);
      obj.material.attenuationColor.copy(obj.userData.trueAttenuation);
      obj.material.transmission = obj.userData.trueTransmission;
      obj.material.opacity = obj.userData.trueOpacity;
    } else {
      obj.material.color.copy(grey);
      obj.material.attenuationColor.copy(grey);
      obj.material.transmission = 0;
      obj.material.opacity = 1;
    }
  });
}

function glowPadWorld() {
  const bounds = hexWorldYBounds(0, ROW_COUNT - 1);
  const hexW = (ACTIVE_COLS - 1) * HEX_HORIZ + 2 * HEX_R;
  const hexH = bounds.maxY - bounds.minY;
  const fit = Math.min(view.cssW / hexW, fitHeight() / hexH) * 0.98;
  return (100 * 0.5) / Math.max(fit, 1);
}

const view = {
  cssW: 0,
  cssH: 0,
  scale: 40,
  originSX: 0,
  originSY: 0,
  worldMinY: 0,
  cameraX: 0,
};

let state = null;
let visualCameraX = 0;
let fly = null;
let dirty = false;
const drawArrivals = [];
let weaponDropAt = 0;
let mapPointer = null;
let mapTipSig = '';
let mapTipHold = null;
/** After leave: tip stays 1s, then 1s grace to reopen at remembered screen pos. */
let mapTipGhost = null;
let openPile = null;
let pileSig = '';
let drag = null;
let handHover = -1;
let handFan = null;
let handPeekPx = 0;
let handCollapseUntil = 0;
const HAND_COLLAPSE_MS = 500;
const HAND_ARC_DEG = 20;
const HAND_ARC_MAX_ROTATE = 5;
const HAND_HOVER_EDGE = 0.1;
const HAND_OVERLAP = 0.36;
const HAND_DRAG_MAX = 25;
const HAND_PULL_LEEWAY = 30;
const HAND_DRAG_ZONE = 0.8;
const HAND_RAISE_MARGIN = 8;
let zoneHover = null;
let mapDown = null;
let spritesReady = false;
let dragActor = null;
let bubbleBack = null;
let bubbleFront = null;
const crewActors = new Map();
let focusAnim = null;
let departAnim = null;
let hits = [];
let seq = 1;


const EVEN_NEIGHBORS = [[1, 0], [1, -1], [0, -1], [-1, -1], [-1, 0], [0, 1]];
const ODD_NEIGHBORS = [[1, 1], [1, 0], [0, -1], [-1, 0], [-1, 1], [0, 1]];
const DIR_NAMES = ['N', 'NW', 'SW', 'S', 'SE', 'NE'];

function dirDelta(col, name) {
  const odd = col & 1;
  const table = {
    N: [0, -1],
    S: [0, 1],
    NE: odd ? [1, 0] : [1, -1],
    SE: odd ? [1, 1] : [1, 0],
    SW: odd ? [-1, 1] : [-1, 0],
    NW: odd ? [-1, 0] : [-1, -1],
  };
  return table[name];
}

function crewMirrored(ch) {
  const rock = ch?.asteroidKey && state?.asteroids.get(ch.asteroidKey);
  if (!rock) return false;
  const dir = dirBetween(rock.col, rock.row, ch.col, ch.row);
  const name = DIR_NAMES[dir];
  return name === 'S' || name === 'SE' || name === 'NE';
}

function dirBetween(col, row, ncol, nrow) {
  for (let i = 0; i < DIR_NAMES.length; i++) {
    const [dc, dr] = dirDelta(col, DIR_NAMES[i]);
    if (col + dc === ncol && row + dr === nrow) return i;
  }
  return -1;
}

function dirScreen(name) {
  const raw = {
    N: [0, -1],
    S: [0, 1],
    NE: [HEX_HORIZ, -0.5],
    SE: [HEX_HORIZ, 0.5],
    SW: [-HEX_HORIZ, 0.5],
    NW: [-HEX_HORIZ, -0.5],
  }[name];
  const len = Math.hypot(raw[0], raw[1]) || 1;
  return { x: raw[0] / len, y: raw[1] / len };
}

function sideOf(rock, col, row) {
  const dir = dirBetween(rock.col, rock.row, col, row);
  if (dir < 0) return 'top';
  const rel = (dir - rock.facing + 6) % 6;
  return rel === 0 || rel === 1 || rel === 5 ? 'top' : 'bottom';
}

function bandFor(zone) {
  if (!state || !zone || zone === 'main') return null;
  if (zone === 'aft') return { first: state.cameraCol, last: state.cameraCol + 3 };
  if (zone === 'bow') {
    const end = state.cameraCol + ACTIVE_COLS - 1;
    return { first: end - 3, last: end };
  }
  return null;
}

function zoneAllows() {
  return true;
}

function activeZone() {
  if (drag && drag.kind === 'die') return state?.dice.get(drag.dieId)?.zone || null;
  return zoneHover;
}

const arrivals = new Map();
const meshes = new Map();
const meshQueue = [];
const meshQueued = new Set();
let buildGen = 0;
let building = false;
let meshGoal = 0;
let meshDone = 0;
let enterPending = false;
let nebulaShaderReady = false;
let rockShaderStarted = false;
let rockShaderReady = false;

function markDirty() { dirty = true; }

function shuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const t = arr[i];
    arr[i] = arr[j];
    arr[j] = t;
  }
  return arr;
}

function esc(value) {
  return String(value).replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[ch]));
}

function pushLog(line) {
  state.log.unshift(line);
  if (state.log.length > 4) state.log.length = 4;
}

function rarityUi(rarity) {
  const info = RARITIES[rarity];
  return info.ui || info.color;
}

function makeDie(zone) {
  const die = makeDieRecord(seq++, zone);
  state.dice.set(die.id, die);
  return die;
}

function slotAccepts(ch, slotIndex, die) {
  return slotAcceptsDie(DEFS[ch.defId], ch.slots, state.dice, slotIndex, die);
}

function crewList() {
  return [...state.crew.values()];
}

function crewAt(col, row) {
  return crewList().find((ch) => ch.col === col && ch.row === row) || null;
}

function crewOn(rock) {
  return crewList().filter((ch) => ch.asteroidKey === rock.key);
}

function hostFor(col, row) {
  const here = hexCenter(col, row);
  let best = null;
  let bestD = Infinity;
  for (const rock of state.asteroids.values()) {
    if (rock.closed) continue;
    if (hexDistance(col, row, rock.col, rock.row) !== 1) continue;
    const center = hexCenter(rock.col, rock.row);
    const dist = Math.hypot(center.x - here.x, center.y - here.y);
    if (dist < bestD - 1e-6) {
      best = rock;
      bestD = dist;
    }
  }
  return best;
}

function neighborsOf(col, row) {
  const deltas = col & 1 ? ODD_NEIGHBORS : EVEN_NEIGHBORS;
  return deltas.map(([dc, dr]) => ({ col: col + dc, row: row + dr }));
}

function ensureSpawned(cameraCol) {
  placeBelt(state, cameraCol, {
    enqueueMesh,
    crewAt,
    noteBagRetired() {
      pushLog('The belt evens out. New asteroids are level 18, 19, or 20.');
    },
  });
}

function amountText(n) {
  const rounded = Math.round(n * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

function rockHas(rock, mineral) {
  return !!rock && (rock.topMineral === mineral || rock.bottomMineral === mineral);
}

function expertMinerals() {
  const found = new Set();
  for (const ch of crewList()) {
    const def = DEFS[ch.defId];
    if (def.oreExpert && ch.hp > 0) found.add(def.ore);
  }
  return found;
}

function digAmount(ch, rock, activation) {
  const def = DEFS[ch.defId];
  let amount = mainAmount(ch);
  if (activation && def.doubleFirst && !ch.doubled) {
    amount *= 2;
    ch.doubled = true;
  }
  return amount;
}

function payOre(entries) {
  const parts = [];
  for (const { mineral, value } of entries) {
    state.ore[mineral] = (state.ore[mineral] || 0) + value;
    parts.push(`+${amountText(value)} ${ORE_NAMES[mineral] || mineral}`);
  }
  return parts;
}

function runDig(ch, rock, side, amount) {
  if (!ch || ch.hp <= 0 || !rock || rock.closed || amount <= 0) return null;
  const def = DEFS[ch.defId];
  const pulled = pullCards(rock, side, amount, {
    analyze: def.oreAnalyzer && rockHas(rock, def.ore) ? def.ore : null,
    experts: expertMinerals(),
  });
  const oreNote = payOre(pulled.ore);
  const hpBefore = ch.hp;
  ch.hp = Math.max(0, ch.hp - pulled.damage);
  const died = ch.hp <= 0;
  revealSide(rock, side);
  const bits = [`${def.name} digs ${pulled.got}`];
  if (oreNote.length) bits.push(oreNote.join(', '));
  if (pulled.damage) bits.push(`${pulled.damage} hazard${pulled.damage === 1 ? '' : 's'}`);
  if (died) bits.push('crew lost');
  else if (pulled.damage) bits.push(`${ch.hp} hp`);
  pushLog(bits.join(' · '));
  return {
    who: def.name,
    uid: ch.uid,
    col: ch.col,
    row: ch.row,
    rockKey: rock.key,
    rockCol: rock.col,
    rockRow: rock.row,
    deckLeft: rock.deck.length,
    quota: amount,
    hpBefore,
    ...pulled,
    died,
    hp: ch.hp,
  };
}

function rememberDig(reports, keepExtract, afterZoom) {
  const shown = reports.filter(Boolean);
  if (!shown.length) return;
  closeDigPop(new Set(shown.map((report) => report.uid)));
  state.digReport = { reports: shown };
  if (!keepExtract) state.extract = null;
  oreInFlight = {};
  if (!reduceMotion) {
    for (const report of shown) {
      for (const card of report.shown) {
        if (card.kind !== 'ore') continue;
        oreInFlight[card.mineral] = (oreInFlight[card.mineral] || 0) + card.value;
      }
    }
  }
  const report = shown[0];
  digAnim = {
    reports: shown,
    index: 0,
    card: 0,
    phase: 'shake',
    t0: performance.now(),
    uid: report.uid,
    deckShown: report.deckLeft + report.shown.length,
    playerShown: report.quota,
    hpShown: report.hpBefore,
    piles: new Map(),
    pileSig: '',
    mover: null,
    badgeShake: false,
    heartShake: false,
    hazardShake: false,
    hpCut: false,
  };
  if (afterZoom) {
    digAnim.phase = 'zoom';
    markDirty();
    return;
  }
  armDigReport(performance.now());
  markDirty();
}

function livingOn(rock) {
  return crewOn(rock).filter((ch) => ch.hp > 0);
}

function crewUp(ch) {
  return !!(ch && state.crew.has(ch.uid) && ch.hp > 0);
}

function sampleRelics(count) {
  return shuffle(Object.keys(RELICS)).slice(0, count).map((id) => ({ id, bought: false }));
}

function rayCells(col, row, dir) {
  const name = DIR_NAMES[dir];
  const cells = [];
  let c = col;
  let r = row;
  for (let n = 0; n < 18; n++) {
    const [dc, dr] = dirDelta(c, name);
    c += dc;
    r += dr;
    if (r < 0 || r >= ROW_COUNT) break;
    cells.push({ col: c, row: r });
  }
  return cells;
}

function starCrew(from) {
  const found = [];
  for (let dir = 0; dir < 6; dir++) {
    for (const cell of rayCells(from.col, from.row, dir)) {
      if (state.asteroids.has(keyOf(cell.col, cell.row))) break;
      const ch = crewAt(cell.col, cell.row);
      if (ch) found.push(ch);
    }
  }
  return found;
}

function starRocks(from) {
  const found = [];
  for (let dir = 0; dir < 6; dir++) {
    for (const cell of rayCells(from.col, from.row, dir)) {
      const rock = state.asteroids.get(keyOf(cell.col, cell.row));
      if (rock) {
        found.push(rock);
        break;
      }
    }
  }
  return found;
}

function draggedCard() {
  if (!drag || drag.kind !== 'card' || !state) return null;
  return state.hand.find((item) => item.uid === drag.cardUid) || null;
}

function dragRange() {
  const card = draggedCard();
  const range = card && DEFS[card.defId].deployRange;
  if (!range || !drag?.hover) return null;
  return { col: drag.hover.col, row: drag.hover.row, range };
}

function cellsInRange(col, row, range) {
  const cells = [];
  for (let c = col - range; c <= col + range; c++) {
    for (let r = row - range; r <= row + range; r++) {
      if (r < 0 || r >= ROW_COUNT) continue;
      if (hexDistance(col, row, c, r) <= range) cells.push({ col: c, row: r });
    }
  }
  return cells;
}

function crewPresent(ch) {
  return !!(ch && state.crew.has(ch.uid) && ch.hp > 0 && !crewIsLeaving(ch.uid));
}

function deployPower(card) {
  let power = relicGrantCount('power');
  for (const other of crewList()) {
    if (!crewPresent(other)) continue;
    if (DEFS[other.defId].playPower && other.color === card.color) power += 1;
  }
  return power;
}

function hoverCrew() {
  const card = draggedCard();
  if (!card || !handFan?.pull || !drag.hover) return null;
  const def = DEFS[card.defId];
  return {
    uid: `hover:${card.uid}`,
    defId: card.defId,
    color: card.color,
    col: drag.hover.col,
    row: drag.hover.row,
    asteroidKey: drag.hover.host?.key || null,
    hp: def.hp,
    power: deployPower(card),
    x2: relicGrantCount('x2'),
    hover: true,
  };
}

function auraSources(ch) {
  const list = crewList().filter((other) => crewPresent(other) && other.uid !== ch.uid);
  const hover = hoverCrew();
  if (hover && hover.uid !== ch.uid) list.push(hover);
  return list;
}

function syncHoverPower() {
  if (!handEl) return;
  const incoming = state ? hoverCrew() : null;
  for (const card of handEl.querySelectorAll('[data-card]')) {
    const powerEl = card.querySelector('.dossier__power');
    if (!powerEl) continue;
    const item = state?.hand.find((entry) => entry.uid === card.dataset.card);
    const printed = item ? DEFS[item.defId].base : powerEl.textContent;
    const shown = incoming && drag.cardUid === card.dataset.card ? mainAmount(incoming) : printed;
    if (powerEl.textContent !== String(shown)) powerEl.textContent = String(shown);
  }
}

function sideToward(rock, col, row) {
  const target = hexCenter(col, row);
  let best = 0;
  let bestD = Infinity;
  for (let dir = 0; dir < DIR_NAMES.length; dir++) {
    const [dc, dr] = dirDelta(rock.col, DIR_NAMES[dir]);
    const next = hexCenter(rock.col + dc, rock.row + dr);
    const dist = Math.hypot(next.x - target.x, next.y - target.y);
    if (dist < bestD) {
      bestD = dist;
      best = dir;
    }
  }
  const rel = (best - rock.facing + 6) % 6;
  return rel === 0 || rel === 1 || rel === 5 ? 'top' : 'bottom';
}

function crewSide(rock, ch) {
  if (dirBetween(rock.col, rock.row, ch.col, ch.row) >= 0) return sideOf(rock, ch.col, ch.row);
  return sideToward(rock, ch.col, ch.row);
}

const digAnims = [];
let digAnim = null;
let oreInFlight = {};
let scrollDrawn = false;

function oreShown(id) {
  return Math.max(0, (state.ore[id] || 0) - (oreInFlight[id] || 0));
}

function oreIconMarkup(mineral) {
  const icon = gemIconHtml(mineral.name, 'store__gem');
  return icon || `<span class="store__name">${esc(mineral.name)}</span>`;
}

function crewTypesLine(def) {
  const types = def?.types || [];
  if (!types.length) return '';
  return `<p class="map-tip__types">${esc(types.join(' · '))}</p>`;
}

function digZoneDelay(anim, key) {
  const order = [];
  if (anim.zones.some((zone) => zone.key === anim.side)) order.push(anim.side);
  if (anim.zones.some((zone) => zone.key === 'core')) order.push('core');
  const other = anim.side === 'top' ? 'bottom' : 'top';
  if (anim.zones.some((zone) => zone.key === other)) order.push(other);
  const index = order.indexOf(key);
  return index < 0 ? 0 : index * anim.count;
}

function digAnimSpan(anim) {
  let tail = anim.count;
  for (const zone of anim.zones) tail = Math.max(tail, digZoneDelay(anim, zone.key) + anim.count);
  return anim.travel + anim.flash + tail;
}

function pushDigAnim(rock, side, amount, from, before, spent) {
  if (reduceMotion || !from) return;
  const zones = ['top', 'bottom', 'core'].filter((key) => spent[key]).map((key) => ({
    key,
    from: before[key],
    to: rock[key],
  }));
  if (!zones.length) return;
  digAnims.push({
    uid: from.uid,
    rockKey: rock.key,
    side,
    amount,
    zones,
    t0: performance.now(),
    travel: 520,
    flash: 180,
    count: 1000,
  });
}

function equippedRelics() {
  return (state.cargo || []).filter((relic) => relic.bearer);
}

function relicGrantCount(grant) {
  return equippedRelics().filter((relic) => RELICS[relic.id].grant === grant).length;
}

function energyCost(def, rock) {
  if (!def) return 0;
  let cost = def.cost;
  if (!state.energyBreakUsed && relicGrantCount('energy')) cost = Math.max(0, cost - 1);
  if (rock && !crewOn(rock).length && relicGrantCount('empty')) cost = Math.max(0, cost - 1);
  return cost;
}

function relicPrice(id) {
  return Math.max(0, RELICS[id].cost - relicGrantCount('price'));
}

function addStat(stats, stat, amount) {
  if (stat === 'power') stats.power += amount;
  else if (stat === 'x2') stats.x2 += amount;
  else if (stat === 'x3') stats.x2 += amount * 2;
}

function unitStats(ch) {
  const def = DEFS[ch.defId];
  const stats = {
    base: def.base,
    power: ch.power || 0,
    x2: ch.x2 || 0,
  };
  if (def.selfStat) addStat(stats, def.selfStat.stat, def.selfStat.amount);
  for (const other of auraSources(ch)) {
    const aura = DEFS[other.defId].aura;
    if (!aura) continue;
    let hit = false;
    if (aura.kind === 'adjacent') hit = hexDistance(other.col, other.row, ch.col, ch.row) === 1;
    else if (other.color !== ch.color) continue;
    else if (aura.kind === 'star') hit = starCrew(other).some((unit) => unit.uid === ch.uid);
    else if (aura.kind === 'aft') {
      const band = bandFor('aft');
      hit = !!band && ch.col >= band.first && ch.col <= band.last;
    }
    if (hit) addStat(stats, aura.stat, aura.amount);
  }
  const rock = state?.asteroids.get(ch.asteroidKey);
  if (def.oreScout && rockHas(rock, def.ore)) stats.power += 1;
  return stats;
}

function mainAmount(ch) {
  const stats = unitStats(ch);
  return stats.base * (1 + stats.x2) + stats.power;
}

function activateCrew(ch) {
  const def = DEFS[ch.defId];
  if (def.gainPower) ch.power = (ch.power || 0) + 1;
  const reports = [];
  if (def.digMode === 'star') {
    const rocks = starRocks(ch);
    if (!rocks.length) pushLog(`${def.name} · no asteroid in line`);
    for (const rock of rocks) {
      if (!crewUp(ch)) break;
      reports.push(runDig(ch, rock, sideToward(rock, ch.col, ch.row), digAmount(ch, rock, true)));
    }
  } else {
    const rock = state.asteroids.get(ch.asteroidKey);
    if (rock) reports.push(runDig(ch, rock, crewSide(rock, ch), digAmount(ch, rock, true)));
  }
  if (crewUp(ch) && def.allyDig) {
    for (const ally of starCrew(ch)) {
      const rock = state.asteroids.get(ally.asteroidKey);
      if (!rock || ally.hp <= 0) continue;
      reports.push(runDig(ally, rock, crewSide(rock, ally), digAmount(ally, rock, false)));
    }
  }
  if (crewUp(ch) && def.activateAstrium) {
    state.astrium += def.activateAstrium;
    pushLog(`${def.name} · +${def.activateAstrium} Astrium`);
  }
  if (crewUp(ch) && def.activateDraw) {
    const card = drawOne();
    if (card) pushLog(`${def.name} draws ${DEFS[card.defId].name}`);
  }
  if (crewUp(ch) && def.activateShield) {
    state.ship.shield = Math.min(shieldMax(), state.ship.shield + def.activateShield);
    pushLog(`${def.name} · shield ${amountText(state.ship.shield)}`);
  }
  if (crewUp(ch) && def.activateDiscard) {
    discardCrew(ch);
    pushLog(`${def.name} discarded`);
  }
  rememberDig(reports);
}

function shieldMax() {
  return 5 + relicGrantCount('shield') + relicGrantCount('shield3') * 3;
}

function drillBudget(rock) {
  let points = 5 + relicGrantCount('drill');
  for (const ch of livingOn(rock)) {
    const def = DEFS[ch.defId];
    if (def.oreDrill && rockHas(rock, def.ore)) points += 1;
  }
  return points;
}

function beginExtract(key) {
  const rock = state.asteroids.get(key);
  if (!rock || rock.closed || !livingOn(rock).length) {
    pushLog('Extract needs a living crew on the asteroid');
    return;
  }
  const reports = [];
  for (const ch of [...livingOn(rock)]) {
    if (!DEFS[ch.defId].extractDig || ch.hp <= 0) continue;
    reports.push(runDig(ch, rock, crewSide(rock, ch), digAmount(ch, rock, false)));
  }
  if (livingOn(rock).length && relicGrantCount('percolator')) {
    const host = livingOn(rock)[0];
    reports.push(runDig(host, rock, crewSide(rock, host), 5));
  }
  const dug = reports.filter(Boolean);
  if (dug.length) rememberDig(dug, true);
  if (!livingOn(rock).length) {
    state.extract = null;
    pushLog('The crew was lost. Extract needs someone still standing.');
    return;
  }
  state.extract = {
    key,
    drills: drillBudget(rock),
    spent: 0,
    bought: {},
    confirm: false,
  };
}

function crewScouts(def) {
  return !!(def && (def.deployScan || def.deployLineScan || def.deployStarScan || def.deployRange));
}

function scoutTargets(ch, rock, def) {
  const list = [];
  const add = (target) => {
    if (target && !list.some((item) => item.key === target.key)) list.push(target);
  };
  if (def.deployScan || def.deployStarScan) add(rock);
  if (def.deployLineScan || def.deployStarScan) {
    for (const target of starRocks(ch)) add(target);
  }
  if (def.deployRange) {
    for (const target of state.asteroids.values()) {
      const dist = hexDistance(ch.col, ch.row, target.col, target.row);
      if (dist > 0 && dist <= def.deployRange) add(target);
    }
  }
  return list;
}

const scanAnims = [];
const SCAN_RADAR = 780;

function queueScout(rocks) {
  const now = performance.now();
  for (const rock of rocks) {
    if (!rock || rock.scouted || scanAnims.some((anim) => anim.key === rock.key)) continue;
    if (reduceMotion) {
      scoutRock(rock);
      continue;
    }
    scanAnims.push({ key: rock.key, t0: now });
  }
}

function stepScanAnims(now) {
  const pending = [];
  for (const anim of scanAnims) {
    if (now - anim.t0 >= SCAN_RADAR) {
      const rock = state?.asteroids.get(anim.key);
      if (rock) scoutRock(rock);
    } else pending.push(anim);
  }
  scanAnims.length = 0;
  scanAnims.push(...pending);
}

function revealSide(rock, side) {
  if (!rock || rock.scouted) return;
  if (side === 'bottom') rock.revealedBottom = true;
  else rock.revealedTop = true;
  if (rock.revealedTop && rock.revealedBottom) rock.scouted = true;
}

function scoutRock(rock) {
  if (!rock) return;
  rock.revealedTop = true;
  rock.revealedBottom = true;
  rock.scouted = true;
}

function onPlay(ch, rock) {
  const def = DEFS[ch.defId];
  const reports = [];
  if (def.deployDig) reports.push(runDig(ch, rock, crewSide(rock, ch), digAmount(ch, rock, false)));
  if (crewScouts(def)) queueScout(scoutTargets(ch, rock, def));
  return reports.filter(Boolean);
}

function cameraXFor(col) {
  return col * HEX_HORIZ - HEX_R;
}

function visibleCol(col) {
  return col >= state.cameraCol && col < state.cameraCol + ACTIVE_COLS;
}

function columnWindow() {
  const first = fly ? state.cameraCol - 1 : state.cameraCol;
  const last = (fly ? fly.toCol : state.cameraCol) + ACTIVE_COLS - 1;
  return { first, last };
}

function legalHexes() {
  const list = [];
  if (!state || state.mode !== 'play') return list;
  for (let col = state.cameraCol; col < state.cameraCol + ACTIVE_COLS; col++) {
    for (let row = 0; row < ROW_COUNT; row++) {
      if (crewAt(col, row) || state.asteroids.has(keyOf(col, row)) || hexHeld(state, col, row)) continue;
      const host = hostFor(col, row);
      if (host) list.push({ col, row, host });
    }
  }
  return list;
}

function deploy(cardUid, col, row) {
  if (state.mode !== 'play') return false;
  const index = state.hand.findIndex((card) => card.uid === cardUid);
  if (index < 0) return false;
  const card = state.hand[index];
  const def = DEFS[card.defId];
  if (crewAt(col, row) || hexHeld(state, col, row)) return false;
  const rock = hostFor(col, row);
  if (!rock || !visibleCol(col)) return false;
  const cost = DEBUG ? 0 : energyCost(def, rock);
  if (state.energy < cost) {
    pushLog(`Need ${cost} energy for ${def.name}`);
    return false;
  }
  if (!DEBUG && !state.energyBreakUsed && relicGrantCount('energy') && cost < def.cost) state.energyBreakUsed = true;
  state.energy -= cost;
  state.hand.splice(index, 1);
  const power = deployPower(card);
  const ch = {
    ...card,
    col,
    row,
    asteroidKey: rock.key,
    slots: Array(def.slots).fill(null),
    drillUsed: false,
    doubled: false,
    hp: def.hp,
    maxHp: def.hp,
    power,
    x2: relicGrantCount('x2'),
  };
  state.crew.set(ch.uid, ch);
  const dug = onPlay(ch, rock);
  if (!crewScouts(def)) openRock(rock.key);
  if (dug.length) rememberDig(dug, false, true);
  if (DEBUG) {
    const drawn = drawOne();
    if (drawn) pushLog(`Drew ${DEFS[drawn.defId].name}`);
  }
  return true;
}

function takeFreeDie(die) {
  const list = state.zones[die.zone];
  if (!list) return false;
  const index = list.indexOf(die.id);
  if (index < 0) return false;
  list.splice(index, 1);
  return true;
}

function returnDieHome(die) {
  const zone = state.zones[die.zone] ? die.zone : 'main';
  die.zone = zone;
  if (!state.zones[zone].includes(die.id)) state.zones[zone].push(die.id);
}

function crewHolding(dieId) {
  return crewList().find((ch) => ch.slots.includes(dieId)) || null;
}

function placeDie(dieId, charUid, slotIndex) {
  const die = state.dice.get(dieId);
  const ch = state.crew.get(charUid);
  if (!die || !ch || ch.drillUsed || die.locked) return false;
  if (slotIndex < 0 || slotIndex >= ch.slots.length || ch.slots[slotIndex]) return false;
  if (!zoneAllows(die, ch.col)) {
    pushLog(die.zone === 'aft'
      ? 'Aft dice only fit the first four columns'
      : 'Bow dice only fit the last four columns');
    return false;
  }
  if (!slotAccepts(ch, slotIndex, die)) return false;
  if (!takeFreeDie(die)) return false;
  ch.slots[slotIndex] = dieId;
  const def = DEFS[ch.defId];
  const values = ch.slots.map((id) => (id ? state.dice.get(id).value : null));
  if (def.pattern === 'counter') {
    const sum = values.reduce((total, value) => total + (value || 0), 0);
    if (sum >= def.threshold) drill(ch);
    else ch.slots = [...ch.slots.filter(Boolean), null];
  } else if (patternOk(def, values)) drill(ch);
  return true;
}

function undoDie(dieId) {
  const die = state.dice.get(dieId);
  const ch = crewHolding(dieId);
  if (!die || !ch || die.locked || ch.drillUsed) return false;
  ch.slots = ch.slots.map((id) => (id === dieId ? null : id));
  if (DEFS[ch.defId].pattern === 'counter') {
    const filled = ch.slots.filter(Boolean);
    ch.slots = [...filled, null];
  }
  returnDieHome(die);
  return true;
}

function discardCrew(ch) {
  for (const id of ch.slots) {
    if (id) state.dice.delete(id);
  }
  state.crew.delete(ch.uid);
  state.discard.push({ uid: ch.uid, defId: ch.defId, color: ch.color });
}

function drill(ch) {
  if (!ch || ch.drillUsed) return false;
  const def = DEFS[ch.defId];
  const values = ch.slots.map((id) => (id ? state.dice.get(id).value : null));
  if (def.pattern === 'counter') {
    const sum = values.reduce((total, value) => total + (value || 0), 0);
    if (sum < def.threshold) return false;
  } else if (!patternOk(def, values)) return false;
  const rock = state.asteroids.get(ch.asteroidKey);
  if (!rock || rock.closed) return false;
  ch.spentFaces = def.pattern === 'straight' ? values.filter((value) => typeof value === 'number').sort((a, b) => a - b) : null;
  for (const id of ch.slots) {
    if (id) state.dice.delete(id);
  }
  if (state.crew.has(ch.uid)) {
    ch.slots = def.pattern === 'counter' ? [null] : ch.slots.map(() => null);
    ch.drillUsed = true;
  }
  activateCrew(ch);
  return true;
}

function drawOne() {
  if (!state || state.hand.length >= HAND_MAX) return null;
  if (!state.deck.length) {
    if (!state.discard.length) return null;
    state.deck = shuffle(state.discard.splice(0));
    pushLog('Discard shuffled into the deck');
  }
  const card = state.deck.pop();
  if (!card) return null;
  state.hand.unshift(card);
  if (!gameScreen.hidden) drawArrivals.push(card.uid);
  return card;
}

function zoneIds() {
  return [...(state.zones.main || [])];
}

function rollShipDice() {
  for (const id of zoneIds()) state.dice.delete(id);
  state.zones = { main: [] };
  const count = 5 + relicGrantCount('dice');
  for (let i = 0; i < count; i++) state.zones.main.push(makeDie('main').id);
}

function dealShipDamage(amount) {
  let left = Math.max(0, amount);
  const shield = Math.min(state.ship.shield, left);
  state.ship.shield -= shield;
  left -= shield;
  state.ship.hp = Math.max(0, state.ship.hp - left);
  if (state.ship.hp === 0) pushLog('Hull breached');
}

function settleWeaponRing() {
  if (!state.weapons || !ringReady(state.weapons, state.dice)) return;
  for (const id of state.weapons.slots) {
    if (id) state.dice.delete(id);
  }
  state.weapons.slots = Array(6).fill(null);
  state.weapons.level = Math.min(LEVEL_MAX, state.weapons.level + 1);
  state.weapons.glowUntil = performance.now() + 900;
  pushLog(`Weapon level ${state.weapons.level}`);
}

function removeEnemy(enemy, reason) {
  removeEnemyMesh(enemy.key);
  state.enemies.delete(enemy.key);
  state.attackedEnemies?.delete(enemy.key);
  state.astrium += 1;
  if (state.openEnemy === enemy.key) {
    state.openEnemy = null;
    state.attack = null;
  }
  pushLog(`${enemy.name} ${reason} · +1 Astrium`);
}

function enemyVolley(minCol) {
  for (const shot of volleyTargets(state, minCol)) {
    if (shot.flee) {
      removeEnemy(shot.enemy, 'fled');
      continue;
    }
    if (shot.stunned) {
      pushLog(`${shot.enemy.name} Stunned!`);
      continue;
    }
    dealShipDamage(shot.damage);
    pushLog(`${shot.enemy.name} deals ${shot.damage}`);
  }
}

function applyStrike(enemy, amount) {
  const result = strikeEnemy(enemy, amount);
  if (result === 'destroy') {
    removeEnemy(enemy, 'destroyed');
    return;
  }
  pushLog(`${enemy.name} takes ${amount} (${enemy.hp}/${enemy.maxHp})`);
}

function enemyFrame(enemy) {
  const center = hexCenter(enemy.col, enemy.row);
  const pad = 1.25;
  return frameFor({
    minX: center.x - pad,
    maxX: center.x + pad,
    minY: center.y - pad,
    maxY: center.y + pad,
  });
}

function attackInFlight() {
  const phase = state?.attack?.phase;
  return phase === 'rolling' || phase === 'choose';
}

function canAttackEnemy(key) {
  if (!state || state.mode !== 'play') return false;
  if (state.openEnemy !== key) return false;
  if (state.attackedEnemies?.has(key)) return false;
  return anyWeaponHasAmmo(state.weapons);
}

function openEnemy(key) {
  const enemy = state.enemies.get(key);
  if (!enemy || state.mode !== 'play') return;
  if (attackInFlight() && state.attack.enemyKey !== key) {
    pushLog('Finish or skip the attack');
    return;
  }
  state.openKey = null;
  state.openEnemy = key;
  if (!state.attack || state.attack.enemyKey !== key) {
    state.attack = { enemyKey: key, picked: [], phase: 'ready', rolls: [], holdMs: 0, holding: false };
  }
  beginFocus(enemyFrame(enemy));
  markDirty();
}

function toggleMissile(wedge) {
  const attack = state.attack;
  if (!attack || attack.phase !== 'choose') return;
  const weapon = weaponOf(state.weapons.installed[wedge]);
  if (!weaponHasAmmo(weapon)) {
    pushLog('No ammo left on that weapon');
    return;
  }
  const index = attack.picked.indexOf(wedge);
  if (index >= 0) attack.picked.splice(index, 1);
  else attack.picked.push(wedge);
  attack.picked.sort((a, b) => a - b);
  markDirty();
}

function beginAttack() {
  const attack = state.attack;
  const enemy = attack && state.enemies.get(attack.enemyKey);
  if (!attack || attack.phase !== 'ready' || !enemy) return;
  if (!canAttackEnemy(enemy.key)) {
    if (state.attackedEnemies?.has(enemy.key)) pushLog('Already attacked this enemy this turn');
    else if (!anyWeaponHasAmmo(state.weapons)) pushLog('No weapons with ammo');
    return;
  }
  const now = performance.now();
  attack.rolls = [];
  state.weapons.installed.forEach((item, wedge) => {
    const count = diceCountFor(item);
    for (let i = 0; i < count; i++) {
      attack.rolls.push({ wedge, die: i, value: rollFace(), t0: now });
    }
  });
  attack.picked = [];
  attack.holdMs = 0;
  attack.holding = false;
  attack.phase = 'rolling';
  markDirty();
}

function skipAttack() {
  const attack = state.attack;
  const key = attack?.enemyKey;
  if (!attack || attack.phase !== 'choose' || !key) return;
  state.attackedEnemies.add(key);
  state.attack = { enemyKey: key, picked: [], phase: 'ready', rolls: [], holdMs: 0, holding: false };
  pushLog('Attack skipped');
  markDirty();
}

function confirmAttack() {
  const attack = state.attack;
  const enemy = attack && state.enemies.get(attack.enemyKey);
  if (!attack || attack.phase !== 'choose' || !enemy) return;
  if (!attack.picked.length) {
    pushLog('Choose weapons to attack, or hold to skip');
    return;
  }
  const total = attackTotal(state.weapons, attack);
  for (const wedge of attack.picked) {
    const weapon = weaponOf(state.weapons.installed[wedge]);
    weapon.ammo = Math.max(0, weapon.ammo - 1);
    state.weapons.installed[wedge] = weapon;
  }
  const key = enemy.key;
  state.attackedEnemies.add(key);
  state.attack = null;
  applyStrike(enemy, total);
  if (state.openEnemy === key && state.enemies.has(key)) {
    state.attack = { enemyKey: key, picked: [], phase: 'ready', rolls: [], holdMs: 0, holding: false };
  } else if (!state.openEnemy) beginFocus(beltFrame());
  markDirty();
}

function placeWeaponDie(dieId, index) {
  const die = state.dice.get(dieId);
  const weapons = state.weapons;
  if (!die || !weapons || die.locked || state.mode !== 'play') return false;
  if (index < 0 || index >= weapons.slots.length || weapons.slots[index]) return false;
  if (die.value !== index + 1) {
    pushLog(`That slot wants a ${index + 1}`);
    return false;
  }
  if (crewHolding(dieId)) return false;
  if (!takeFreeDie(die)) return false;
  weapons.slots[index] = dieId;
  return true;
}

function undoWeaponDie(index) {
  const id = state.weapons?.slots[index];
  const die = id && state.dice.get(id);
  if (!die || die.locked) return false;
  state.weapons.slots[index] = null;
  returnDieHome(die);
  return true;
}

function finishRound(toCol) {
  const fromCol = state.cameraCol;
  settleWeaponRing();
  enemyVolley(fromCol);
  state.attackedEnemies = new Set();
  if (state.attack && (state.attack.phase === 'rolling' || state.attack.phase === 'choose')) state.attack = null;
  pruneBoard(state, toCol);
  if (state.openEnemy && !state.enemies.has(state.openEnemy)) {
    state.openEnemy = null;
    state.attack = null;
  }
  state.cameraCol = toCol;
  visualCameraX = cameraXFor(toCol);
  let leftBehind = 0;
  for (const ch of crewList()) {
    const rock = state.asteroids.get(ch.asteroidKey);
    if (rock && rock.col >= toCol) continue;
    if (!rock && ch.col >= toCol) continue;
    discardCrew(ch);
    leftBehind += 1;
  }

  const liveRocks = new Set(crewList().map((ch) => ch.asteroidKey));
  for (const rock of [...state.asteroids.values()]) {
    if (rock.col >= toCol || liveRocks.has(rock.key)) continue;
    state.asteroids.delete(rock.key);
    const mesh = meshes.get(rock.key);
    if (mesh) {
      scene.remove(mesh);
      disposeAsteroid(mesh);
      meshes.delete(rock.key);
    }
    meshQueued.delete(rock.key);
    if (state.openKey === rock.key) state.openKey = null;
  }
  for (const sat of [...state.satellites.values()]) {
    if (sat.col < toCol) state.satellites.delete(sat.key);
  }

  for (const ch of crewList()) {
    ch.drillUsed = false;
    ch.spentFaces = null;
    for (const id of ch.slots) {
      const die = id && state.dice.get(id);
      if (die) die.locked = true;
    }
  }
  for (const id of state.weapons.slots) {
    const die = id && state.dice.get(id);
    if (die) die.locked = true;
  }
  state.energyBreakUsed = false;
  state.rerollUsed = false;
  state.armRelic = null;
  state.shop = null;
  state.ship.shield = shieldMax();
  const refreshed = Math.min(MAX_ENERGY, state.energy + 2);
  state.energy = Math.max(state.energy, refreshed);
  state.round += 1;
  const draws = 1 + relicGrantCount('hand');
  const drawn = [];
  for (let i = 0; i < draws; i++) {
    const card = drawOne();
    if (card) drawn.push(DEFS[card.defId].name);
  }
  rollShipDice();
  ensureSpawned(state.cameraCol);
  const arrived = promoteWarnings(state, () => `e${seq++}`);
  if (arrived.length) pushLog(arrived.map((enemy) => `${enemy.name} arrives`).join(' · '));
  if (placeWarning(state, crewAt)) pushLog('A raider is inbound');
  const bits = [`Round ${state.round}`, `energy ${state.energy}`];
  if (drawn.length) bits.push(`drew ${drawn.join(', ')}`);
  if (leftBehind) bits.push(`${leftBehind} crew discarded`);
  pushLog(bits.join(' · '));
  state.mode = 'play';
  markDirty();
}

function startFly() {
  if (!state || (state.mode !== 'play' && state.mode !== 'astrium')) return;
  if (departAnim) return;
  cancelDrag();
  closeDigPop();
  state.mode = 'fly';
  state.openKey = null;
  state.openEnemy = null;
  if (state.attack?.phase === 'ready') state.attack = null;
  focusAnim = null;
  applyFrame(beltFrame());
  const toCol = state.cameraCol + 1;
  ensureSpawned(toCol);
  fly = {
    from: cameraXFor(state.cameraCol),
    to: cameraXFor(toCol),
    t0: performance.now(),
    toCol,
    dur: reduceMotion ? 160 : 700,
  };
  markDirty();
}

function clearEnemyMeshes() {
  raiders.clearEnemyMeshes(state);
}

function removeEnemyMesh(key) {
  raiders.removeEnemyMesh(state, key);
}

function syncEnemyMesh(enemy) {
  raiders.syncEnemyMesh(state, enemy);
}

function clearMeshes() {
  buildGen += 1;
  building = false;
  meshQueue.length = 0;
  meshQueued.clear();
  meshGoal = 0;
  meshDone = 0;
  for (const mesh of meshes.values()) {
    scene.remove(mesh);
    disposeAsteroid(mesh);
  }
  meshes.clear();
  clearEnemyMeshes();
}

function enqueueMesh(rock) {
  if (meshes.has(rock.key) || meshQueued.has(rock.key)) return;
  meshQueued.add(rock.key);
  meshQueue.push(rock);
  meshGoal += 1;
  pumpMesh(buildGen);
}

function pumpMesh(gen) {
  if (gen !== buildGen || building) return;
  const rock = meshQueue.shift();
  if (!rock) {
    surveyEl.hidden = true;
    maybeReveal();
    return;
  }
  building = true;
  if (!gameScreen.hidden) {
    surveyEl.hidden = false;
    surveyEl.textContent = `Shaping a ${RARITIES[rock.rarity].name} rock…`;
  }
  paintBoot();
  setTimeout(() => {
    if (gen !== buildGen) return;
    meshQueued.delete(rock.key);
    try {
      if (state && state.asteroids.has(rock.key) && !meshes.has(rock.key)) {
        const mesh = buildMesh(rock);
        scene.add(mesh);
        meshes.set(rock.key, mesh);
        warmRockShader();
      }
    } catch (err) {
      console.error(err);
    }
    meshDone += 1;
    if (gen !== buildGen) return;
    building = false;
    paintBoot();
    pumpMesh(gen);
  }, 0);
}

function buildMesh(rock) {
  const rarity = RARITIES[rock.rarity];
  const stretch = variedStretch(rock.seed, FIELD_PARAMS);
  const mesh = createAsteroid(FIELD_PARAMS, rock.seed, rockMaterial, {
    stretch,
    crystalColor: rarity.color,
    crystalCount: CRYSTAL_COUNTS[rock.rarity] ?? 6,
    detail: FIELD_PARAMS.detail,
    fitRadius: 0.4,
  });
  syncRockPaint(mesh, rock);
  const motion = variedMotion(rock.seed);
  mesh.userData.spin = reduceMotion ? 0 : motion.spin;
  mesh.userData.facing = rock.facing * (Math.PI / 3);
  mesh.quaternion.identity();
  mesh.rotateZ(mesh.userData.facing);
  mesh.rotateY(motion.phase);
  const center = hexCenter(rock.col, rock.row);
  mesh.position.set(center.x, -center.y, 0);
  return mesh;
}

function createRun() {
  const colors = shuffle(Object.keys(CREW)).slice(0, 3);
  const starters = DEF_ORDER.filter((id) => DEFS[id].rarity === 'base');
  const deck = [];
  for (const color of colors) {
    for (const defId of starters) {
      deck.push({ uid: `c${seq++}`, defId, color });
    }
  }
  shuffle(deck);
  state = {
    mode: 'play',
    round: 1,
    energy: 2,
    astrium: 0,
    ore: {},
    amenity: { level: 1, points: 0 },
    cpu: { level: 1, points: 0 },
    ship: { hp: 10, shield: 5 },
    shake: 0,
    rerollUsed: false,
    levelBag: freshLevelBag(),
    cameraCol: 0,
    deck,
    discard: [],
    hand: [],
    crewColors: colors,
    crew: new Map(),
    asteroids: new Map(),
    spawned: new Set(),
    zones: { main: [] },
    dice: new Map(),
    cargo: [],
    satellites: new Map(),
    enemies: new Map(),
    warnings: new Map(),
    enemyIndex: 0,
    enemyMeshes: new Map(),
    attackedEnemies: new Set(),
    weapons: freshWeapons(),
    openEnemy: null,
    attack: null,
    craftOpen: false,
    craftPick: null,
    craftOre: null,
    craftBankUid: null,
    nextSatCol: SATELLITE_EVERY,
    energyBreakUsed: false,
    armRelic: null,
    log: [],
    openKey: null,
    digReport: null,
    extract: null,
  };
  for (let i = 0; i < 5; i++) drawOne();
  rollShipDice();
  ensureSpawned(0);
  placeWarning(state, crewAt);
  pushLog(`Round 1 · crew colors ${colors.map((id) => CREW[id].label).join(', ')}`);
  visualCameraX = cameraXFor(0);
  fly = null;
  focusAnim = null;
  departAnim = null;
  markDirty();
}

function showTitle() {
  cancelDrag();
  clearMeshes();
  state = null;
  fly = null;
  departAnim = null;
  titleScreen.hidden = false;
  gameScreen.hidden = true;
  openPile = null;
  pileSig = '';
  drawArrivals.length = 0;
  gameScreen.classList.remove('is-pile');
  const pileLock = document.getElementById('pileLock');
  if (pileLock) pileLock.hidden = true;
  const pilePop = document.getElementById('pilePop');
  if (pilePop) {
    pilePop.hidden = true;
    pilePop.innerHTML = '';
  }
  const craftPop = document.getElementById('craftPop');
  if (craftPop) {
    craftPop.hidden = true;
    craftPop.innerHTML = '';
  }
  surveyEl.hidden = true;
  focusAnim = null;
  focusInfo.hidden = true;
  focusNav.hidden = true;
}

function bootFraction() {
  const meshes = meshGoal ? Math.min(1, meshDone / meshGoal) : 0;
  const shaders = (nebulaShaderReady ? 0.5 : 0) + (rockShaderReady ? 0.5 : 0);
  return meshes * 0.8 + shaders * 0.2;
}

function paintBoot() {
  const fill = document.getElementById('bootProgressFill');
  const label = document.getElementById('bootProgressLabel');
  if (!fill || !label) return;
  const amount = Math.round(bootFraction() * 100);
  fill.style.width = `${amount}%`;
  fill.parentElement?.setAttribute('aria-valuenow', String(amount));
  label.textContent = meshGoal ? `Charting the belt… ${Math.min(meshDone, meshGoal)} / ${meshGoal}` : 'Charting the belt…';
}

function beltReady() {
  return !!(state && !building && meshQueue.length === 0 && meshDone >= meshGoal && nebulaShaderReady && rockShaderReady);
}

function maybeReveal() {
  paintBoot();
  if (enterPending && beltReady()) revealGame();
}

function revealGame() {
  enterPending = false;
  const boot = document.getElementById('bootProgress');
  if (boot) boot.hidden = true;
  titleScreen.hidden = true;
  gameScreen.hidden = false;
  syncView();
}

function warmNebulaShader() {
  const job = renderer.compileAsync
    ? renderer.compileAsync(nebula.scene, nebula.camera)
    : Promise.resolve(renderer.compile?.(nebula.scene, nebula.camera));
  Promise.resolve(job).catch(() => {}).then(() => {
    nebulaShaderReady = true;
    maybeReveal();
  });
}

function warmRockShader() {
  if (rockShaderStarted || !meshes.size) return;
  rockShaderStarted = true;
  const job = renderer.compileAsync
    ? renderer.compileAsync(scene, camera)
    : Promise.resolve(renderer.compile?.(scene, camera));
  Promise.resolve(job).catch(() => {}).then(() => {
    rockShaderReady = true;
    maybeReveal();
  });
}

function warmBelt() {
  if (state) return;
  try {
    createRun();
  } catch (err) {
    console.error(err);
    const bootError = document.getElementById('bootError');
    if (bootError) {
      bootError.hidden = false;
      bootError.textContent = 'The belt could not be charted.';
    }
  }
}

function startGame() {
  playTheme();
  warmBelt();
  if (beltReady()) {
    revealGame();
    return;
  }
  enterPending = true;
  const button = document.getElementById('btnStart');
  if (button) button.disabled = true;
  const boot = document.getElementById('bootProgress');
  if (boot) boot.hidden = false;
  paintBoot();
}

function syncView() {
  const rect = viewEl.getBoundingClientRect();
  const cssW = Math.max(1, Math.round(rect.width));
  const cssH = Math.max(1, Math.round(rect.height));
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  overlay.width = Math.max(1, Math.floor(cssW * dpr));
  overlay.height = Math.max(1, Math.floor(cssH * dpr));
  octx.setTransform(dpr, 0, 0, dpr, 0, 0);
  renderer.setPixelRatio(dpr);
  renderer.setSize(cssW, cssH, false);
  view.cssW = cssW;
  view.cssH = cssH;
  const held = focusAnim?.tag === 'depart' ? null : heldFrame();
  if (focusAnim) focusAnim.to = held || beltFrame();
  else applyFrame(held || beltFrame());
}

function fitHeight() {
  return Math.max(1, view.cssH - DICE_BAR);
}

function heldFrame() {
  if (state?.openKey) {
    const rock = state.asteroids.get(state.openKey);
    if (rock) return frameFor(focusBounds(rock));
  }
  if (state?.openEnemy) {
    const enemy = state.enemies.get(state.openEnemy);
    if (enemy) return enemyFrame(enemy);
  }
  return null;
}

function beltFrame() {
  const bounds = hexWorldYBounds(0, ROW_COUNT - 1);
  const hexW = (ACTIVE_COLS - 1) * HEX_HORIZ + 2 * HEX_R;
  const hexH = bounds.maxY - bounds.minY;
  const pad = glowPadWorld();
  const padX = Math.max(0.08, pad - HEX_R);
  const padY = Math.max(0.08, pad - 0.5);
  const viewW = hexW + padX * 2;
  const viewH = hexH + padY * 2;
  const scale = Math.min(view.cssW / viewW, fitHeight() / viewH) * 0.98;
  return {
    cameraX: visualCameraX,
    scale,
    originSX: (view.cssW - viewW * scale) / 2 + padX * scale,
    originSY: (fitHeight() - viewH * scale) / 2 + padY * scale,
    worldMinY: bounds.minY,
  };
}

function focusBounds(rock) {
  const cells = [{ col: rock.col, row: rock.row }, ...neighborsOf(rock.col, rock.row)]
    .filter((cell) => cell.row >= 0 && cell.row < ROW_COUNT);
  const flat = 0.5;
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const cell of cells) {
    const center = hexCenter(cell.col, cell.row);
    minX = Math.min(minX, center.x - flat);
    maxX = Math.max(maxX, center.x + flat);
    minY = Math.min(minY, center.y - flat);
    maxY = Math.max(maxY, center.y + flat);
  }
  return { minX, maxX, minY, maxY };
}

function frameFor(bounds) {
  if (!bounds) return beltFrame();
  const pad = glowPadWorld();
  const minX = bounds.minX - pad;
  const maxX = bounds.maxX + pad;
  const minY = bounds.minY - pad;
  const maxY = bounds.maxY + pad;
  const worldW = Math.max(0.01, maxX - minX);
  const worldH = Math.max(0.01, maxY - minY);
  const scale = Math.min(view.cssW / worldW, fitHeight() / worldH) * 0.92;
  return {
    cameraX: minX,
    scale,
    originSX: (view.cssW - worldW * scale) / 2,
    originSY: (fitHeight() - worldH * scale) / 2,
    worldMinY: minY,
  };
}

function applyFrame(frame) {
  view.cameraX = frame.cameraX;
  view.scale = frame.scale;
  view.originSX = frame.originSX;
  view.originSY = frame.originSY;
  view.worldMinY = frame.worldMinY;
}

function lerpFrame(a, b, t) {
  const frame = {};
  for (const key of ['cameraX', 'scale', 'originSX', 'originSY', 'worldMinY']) {
    frame[key] = a[key] + (b[key] - a[key]) * t;
  }
  return frame;
}

function currentFrame() {
  return {
    cameraX: view.cameraX,
    scale: view.scale,
    originSX: view.originSX,
    originSY: view.originSY,
    worldMinY: view.worldMinY,
  };
}

function beginFocus(to, tag) {
  focusAnim = {
    from: currentFrame(),
    to,
    t0: performance.now(),
    dur: reduceMotion ? 160 : 480,
    tag: tag || '',
  };
}

function openRock(key) {
  const rock = state?.asteroids.get(key);
  if (!rock || state.mode !== 'play') return;
  if (attackInFlight()) {
    pushLog('Finish or skip the attack');
    return;
  }
  if (digAnim && digAnim.reports[digAnim.index]?.rockKey !== key) return;
  state.openKey = key;
  beginFocus(frameFor(focusBounds(rock)));
  markDirty();
}

function focusDigRock(key) {
  if (!state || state.mode !== 'play' || !key || state.openKey === key) return;
  const rock = state.asteroids.get(key);
  if (!rock) return;
  state.openKey = key;
  beginFocus(frameFor(focusBounds(rock)));
  markDirty();
}

function closeFocus() {
  if (!state) return;
  const wasEnemy = !!state.openEnemy;
  const wasRock = !!state.openKey;
  state.openEnemy = null;
  // Mid-attack zoom-out keeps the rolls; only clear a ready (not yet rolled) attack.
  if (state.attack?.phase === 'ready') state.attack = null;
  if (digAnim) closeDigPop();
  if (!wasRock && !focusAnim && !wasEnemy && !attackInFlight()) return;
  state.openKey = null;
  beginFocus(beltFrame());
  markDirty();
}

function crewedRocks() {
  return [...state.asteroids.values()]
    .filter((rock) => crewOn(rock).length && (visibleCol(rock.col) || crewOn(rock).some((ch) => visibleCol(ch.col))))
    .sort((a, b) => a.col - b.col || a.row - b.row);
}

function neighborCrewRock(dir) {
  const list = crewedRocks();
  const rock = state.asteroids.get(state.openKey);
  if (!rock || !list.length) return null;
  const index = list.findIndex((item) => item.key === rock.key);
  if (index >= 0) return list[index + dir] || null;
  if (dir > 0) return list.find((item) => item.col > rock.col || (item.col === rock.col && item.row > rock.row)) || null;
  return [...list].reverse().find((item) => item.col < rock.col || (item.col === rock.col && item.row < rock.row)) || null;
}

function stepFocus(dir) {
  const next = neighborCrewRock(dir);
  if (next) openRock(next.key);
}

function syncCamera() {
  if (!focusAnim && !state?.openKey && !state?.openEnemy) view.cameraX = visualCameraX;
  const worldLeft = view.cameraX + (0 - view.originSX) / view.scale;
  const worldRight = view.cameraX + (view.cssW - view.originSX) / view.scale;
  const worldTop = view.worldMinY + (0 - view.originSY) / view.scale;
  const worldBottom = view.worldMinY + (view.cssH - view.originSY) / view.scale;
  camera.left = worldLeft;
  camera.right = worldRight;
  camera.top = -worldTop;
  camera.bottom = -worldBottom;
  camera.updateProjectionMatrix();
  const cx = (worldLeft + worldRight) / 2;
  const cy = -((worldTop + worldBottom) / 2);
  sun.position.set(cx + 7, cy + 9, 22);
  sun.target.position.set(cx, cy, 0);
  rim.position.set(cx - 9, cy + 1.5, 14);
  rim.target.position.set(cx, cy, 0);
}

function worldToScreen(x, y) {
  return {
    x: view.originSX + (x - view.cameraX) * view.scale,
    y: view.originSY + (y - view.worldMinY) * view.scale,
  };
}

function screenToWorld(px, py) {
  return {
    x: view.cameraX + (px - view.originSX) / view.scale,
    y: view.worldMinY + (py - view.originSY) / view.scale,
  };
}

function hexAt(px, py) {
  if (!state) return null;
  const world = screenToWorld(px, py);
  const first = state.cameraCol - 1;
  const last = state.cameraCol + ACTIVE_COLS + 1;
  let best = null;
  let bestD = 0.48;
  for (let col = first; col <= last; col++) {
    for (let row = 0; row < ROW_COUNT; row++) {
      const center = hexCenter(col, row);
      const dist = Math.hypot(center.x - world.x, center.y - world.y);
      if (dist < bestD) {
        best = { col, row };
        bestD = dist;
      }
    }
  }
  return best;
}

function traceHex(ctx, sx, sy, radius) {
  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const angle = (i * Math.PI) / 3;
    const x = sx + Math.cos(angle) * radius;
    const y = sy + Math.sin(angle) * radius;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

function sharedEdgeKey(x0, y0, x1, y1) {
  const q = (n) => Math.round(n * 2);
  let ax = q(x0);
  let ay = q(y0);
  let bx = q(x1);
  let by = q(y1);
  if (ax > bx || (ax === bx && ay > by)) {
    const swapX = ax;
    const swapY = ay;
    ax = bx;
    ay = by;
    bx = swapX;
    by = swapY;
  }
  return `${ax},${ay},${bx},${by}`;
}

function drawHexGrid(ctx, col0, col1, focusRock, first, last) {
  const radius = HEX_R * view.scale;
  const seen = new Set();
  ctx.beginPath();
  for (let col = col0; col <= col1; col++) {
    for (let row = 0; row < ROW_COUNT; row++) {
      if (!cellShown(col, row, focusRock, first, last)) continue;
      const center = hexCenter(col, row);
      const screen = worldToScreen(center.x, center.y);
      for (let i = 0; i < 6; i++) {
        const a0 = (i * Math.PI) / 3;
        const a1 = ((i + 1) * Math.PI) / 3;
        const x0 = screen.x + Math.cos(a0) * radius;
        const y0 = screen.y + Math.sin(a0) * radius;
        const x1 = screen.x + Math.cos(a1) * radius;
        const y1 = screen.y + Math.sin(a1) * radius;
        const key = sharedEdgeKey(x0, y0, x1, y1);
        if (seen.has(key)) continue;
        seen.add(key);
        ctx.moveTo(x0, y0);
        ctx.lineTo(x1, y1);
      }
    }
  }
  ctx.strokeStyle = 'rgba(198, 214, 230, 0.55)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

const SCAN_SWEEP = 280;

function easeOut(t) {
  return 1 - (1 - t) ** 2;
}

function scanDone(rock) {
  return rock.scannedAt != null && (reduceMotion || performance.now() - rock.scannedAt >= SCAN_SWEEP * 2);
}

function rockScouted(rock) {
  if (!rock) return false;
  if (rock.scouted) return true;
  return crewList().some((ch) => DEFS[ch.defId].alwaysScan && ch.hp > 0);
}

function sideOpen(rock, side) {
  if (rockScouted(rock)) return true;
  return side === 'bottom' ? !!rock.revealedBottom : !!rock.revealedTop;
}

function rockLook(rock) {
  const scouted = rockScouted(rock);
  const topOpen = sideOpen(rock, 'top');
  const bottomOpen = sideOpen(rock, 'bottom');
  return {
    key: `${scouted ? 1 : 0}:${topOpen ? rock.topMineral : ''}:${bottomOpen ? rock.bottomMineral : ''}`,
    top: topOpen ? mineralById[rock.topMineral].hex : HIDDEN_ROCK,
    bottom: bottomOpen ? mineralById[rock.bottomMineral].hex : HIDDEN_ROCK,
    scouted,
  };
}

function coreVisible(rock) {
  return !!(rock.coreRevealed || rock.cracked || rock.top === 0 || rock.bottom === 0);
}

function coreDrawOpen(rock) {
  if (rock.coreRevealed || rock.cracked) return true;
  const pending = (key) => digAnims.some((anim) => {
    if (anim.rockKey !== rock.key) return false;
    const zone = anim.zones.find((item) => item.key === key && item.from > 0 && item.to === 0);
    if (!zone) return false;
    const start = anim.travel + anim.flash + digZoneDelay(anim, key);
    return performance.now() - anim.t0 < start + anim.count;
  });
  if ((rock.top === 0 && pending('top')) || (rock.bottom === 0 && pending('bottom'))) return false;
  return coreVisible(rock);
}

function depthText(ctx, x, y, text, font, faded) {
  const px = font > 18 ? 16 : 8;
  ctx.save();
  ctx.globalAlpha = faded ? 0.45 : 1;
  ctx.fillStyle = '#f4f1e8';
  ctx.font = numFont(px);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x, y + 1);
  ctx.restore();
}

function traceHalf(ctx, x, y, r, north, top) {
  const ang = Math.atan2(north.y, north.x);
  const a0 = ang - Math.PI / 2;
  const a1 = ang + Math.PI / 2;
  ctx.beginPath();
  if (top) ctx.arc(x, y, r, a0, a1);
  else ctx.arc(x, y, r, a1, a0 + Math.PI * 2);
  ctx.closePath();
}

function drawHalf(ctx, cx, cy, r, north, top, shift, text, font, faded, stroke) {
  const sign = top ? 1 : -1;
  const x = cx + north.x * shift * sign;
  const y = cy + north.y * shift * sign;
  traceHalf(ctx, x, y, r, north, top);
  ctx.fillStyle = '#10151c';
  ctx.fill();
  ctx.save();
  ctx.globalAlpha = 0.34;
  ctx.fillStyle = stroke;
  ctx.fill();
  ctx.restore();
  ctx.lineWidth = 2;
  ctx.strokeStyle = stroke;
  ctx.stroke();
  depthText(ctx, x + north.x * sign * r * 0.42, y + north.y * sign * r * 0.42, text, font, faded);
}

function drawRetina(ctx, x, y, r) {
  ctx.save();
  ctx.strokeStyle = 'rgba(214, 236, 255, 0.95)';
  ctx.lineWidth = Math.max(2, r * 0.09);
  ctx.lineCap = 'butt';
  const segments = 12;
  const step = (Math.PI * 2) / segments;
  const gap = step * 0.36;
  for (let i = 0; i < segments; i++) {
    const start = -Math.PI / 2 + i * step + gap / 2;
    ctx.beginPath();
    ctx.arc(x, y, r, start, start + step - gap);
    ctx.stroke();
  }
  ctx.restore();
}

function drawRadar(ctx, x, y, r, t) {
  const sweep = Math.max(0, Math.min(1, t));
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.arc(x, y, r, -Math.PI / 2, -Math.PI / 2 + sweep * Math.PI * 2);
  ctx.closePath();
  ctx.fillStyle = 'rgba(255, 186, 110, 0.5)';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.lineWidth = 2;
  ctx.strokeStyle = 'rgba(255, 214, 160, 0.9)';
  ctx.stroke();
  ctx.restore();
}

function drawScan(ctx, x, y, r, phase) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.clip();
  ctx.fillStyle = '#8d939e';
  ctx.fillRect(x - r, y - r, r * 2, r * 2);
  const sweep = (t, color) => {
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.arc(x, y, r + 1, -Math.PI / 2, -Math.PI / 2 + easeOut(t) * Math.PI * 2);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
  };
  if (phase < 1) sweep(phase, '#f7f9fc');
  else {
    ctx.fillStyle = '#f7f9fc';
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
    sweep(phase - 1, '#0c1016');
  }
  ctx.restore();
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.lineWidth = 2;
  ctx.strokeStyle = 'rgba(210, 216, 224, 0.8)';
  ctx.stroke();
}

function depthShown(rock, key) {
  const now = performance.now();
  let shown = rock[key];
  let best = -1;
  for (const anim of digAnims) {
    if (anim.rockKey !== rock.key || anim.t0 < best) continue;
    const zone = anim.zones.find((item) => item.key === key);
    if (!zone) continue;
    const age = now - anim.t0;
    const start = anim.travel + anim.flash + digZoneDelay(anim, key);
    if (age >= start + anim.count) continue;
    best = anim.t0;
    if (age < start) shown = zone.from;
    else {
      const drop = zone.from - zone.to;
      const stepped = Math.min(drop, Math.floor(((age - start) / anim.count) * (drop + 1)));
      shown = zone.from - stepped;
    }
  }
  return shown;
}

function depthLayout(rock, screen, radius) {
  const north = dirScreen(DIR_NAMES[rock.facing]);
  const rockR = radius * (0.4 / HEX_R);
  const bubble = Math.max(9, Math.min(14, rockR * 0.34)) * 1.1;
  const r = bubble * Math.SQRT2;
  const font = Math.max(11, (bubble / 1.1) * 0.72 * 1.2);
  let open = 0;
  if (coreDrawOpen(rock) && rock.coreAt != null) {
    const t = reduceMotion ? 1 : Math.min(1, (performance.now() - rock.coreAt) / 220);
    open = easeOut(t);
  }
  const shift = open * r * 0.55;
  const at = (sign) => ({
    x: screen.x + north.x * sign * (shift + r * 0.42),
    y: screen.y + north.y * sign * (shift + r * 0.42),
  });
  return { north, r, font, open, shift, top: at(1), bottom: at(-1), core: { x: screen.x, y: screen.y } };
}

function drawDepths(ctx, rock, screen, radius) {
  if (!crewOn(rock).length || rock.scannedAt == null) return;
  const elapsed = performance.now() - rock.scannedAt;
  const phase = reduceMotion ? 2 : elapsed / SCAN_SWEEP;
  const layout = depthLayout(rock, screen, radius);
  if (phase < 2) drawScan(ctx, screen.x, screen.y, layout.r, Math.max(0, Math.min(2, phase)));
}

function drawCore(ctx, cx, cy, north, shift, half, topHex, bottomHex, open) {
  const px = -north.y;
  const py = north.x;
  const topX = cx + north.x * shift;
  const topY = cy + north.y * shift;
  const botX = cx - north.x * shift;
  const botY = cy - north.y * shift;
  const corners = [
    [topX + px * half, topY + py * half],
    [topX - px * half, topY - py * half],
    [botX - px * half, botY - py * half],
    [botX + px * half, botY + py * half],
  ];
  ctx.save();
  ctx.beginPath();
  corners.forEach(([x, y], index) => (index ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.closePath();
  ctx.globalAlpha = open;
  ctx.fillStyle = '#10151c';
  ctx.fill();
  const grad = ctx.createLinearGradient(topX, topY, botX, botY);
  grad.addColorStop(0, topHex);
  grad.addColorStop(1, bottomHex);
  ctx.globalAlpha = open * 0.34;
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.globalAlpha = open * 0.72;
  ctx.lineWidth = 2;
  ctx.strokeStyle = grad;
  ctx.stroke();
  ctx.restore();
}

function cellShown(col, row, focusRock, first, last) {
  if (row < 0 || row >= ROW_COUNT) return false;
  const enemy = !focusRock && state?.openEnemy ? state.enemies.get(state.openEnemy) : null;
  const anchor = focusRock || enemy;
  if (!anchor) return col >= first && col <= last;
  return hexDistance(col, row, anchor.col, anchor.row) <= 1;
}

function roundRect(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function drawPips(ctx, x, y, size, value, color) {
  const inset = size * 0.22;
  const span = size - inset * 2;
  const pip = Math.max(1.4, size * 0.1);
  ctx.fillStyle = color;
  for (const index of PIP_CELLS[value] || []) {
    const cx = x + inset + (index % 3) * (span / 2);
    const cy = y + inset + Math.floor(index / 3) * (span / 2);
    ctx.beginPath();
    ctx.arc(cx, cy, pip, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawDieFace(ctx, x, y, size, value) {
  roundRect(ctx, x, y, size, size, size * 0.16);
  ctx.fillStyle = '#f7f1e6';
  ctx.fill();
  ctx.lineWidth = Math.max(1, size * 0.045);
  ctx.strokeStyle = 'rgba(48, 28, 14, 0.55)';
  ctx.stroke();
  drawPips(ctx, x, y, size, value, '#1c140e');
}

function crewReadoutPx(mul) {
  const zoom = Math.max(0, Math.min(1, (mul || 1) - 1));
  return 34 + zoom * 16;
}

function crewReadoutFont(mul, scale = 1) {
  const zoom = Math.max(0, Math.min(1, (mul || 1) - 1));
  return Math.max(12, Math.round((13 + zoom * 6) * (scale || 1)));
}

function drillBadgeMul(beltScale) {
  const belt = beltScale || view.scale || 1;
  let peak = belt;
  if (focusAnim) peak = Math.max(focusAnim.from.scale, focusAnim.to.scale);
  if (state?.openKey) {
    const rock = state.asteroids.get(state.openKey);
    if (rock) peak = Math.max(peak, frameFor(focusBounds(rock)).scale);
  }
  if (peak <= belt * 1.02) return 1;
  const t = (view.scale - belt) / (peak - belt);
  return 1 + Math.max(0, Math.min(1, t));
}

const DRILL_BADGE_W = 96.54;
const DRILL_BADGE_H = 90.97;
const DRILL_BADGE_CY = 0.5983;
const DRILL_BADGE_PATH = 'M 54.32 2.54 A 166.67 166.67 0 0 1 96.23 75.12 A 8.50 8.50 0 0 1 90.18 85.61 A 166.67 166.67 0 0 1 6.36 85.61 A 8.50 8.50 0 0 1 0.30 75.12 A 166.67 166.67 0 0 1 42.21 2.54 A 8.50 8.50 0 0 1 54.32 2.54 Z';

let drillBadgeQueue = [];

function drillBadgeLayer() {
  let layer = document.getElementById('drillBadges');
  if (!layer) {
    layer = document.createElement('div');
    layer.id = 'drillBadges';
    layer.hidden = true;
    document.body.append(layer);
  }
  return layer;
}

function hideDrillBadges() {
  const layer = document.getElementById('drillBadges');
  if (layer) layer.hidden = true;
  drillBadgeQueue = [];
}

function syncDrillBadges() {
  const layer = drillBadgeLayer();
  const items = drillBadgeQueue;
  drillBadgeQueue = [];
  if (!state || gameScreen.hidden) {
    layer.hidden = true;
    return;
  }
  const rect = viewEl.getBoundingClientRect();
  layer.hidden = false;
  layer.style.left = `${rect.left}px`;
  layer.style.top = `${rect.top}px`;
  layer.style.width = `${rect.width}px`;
  layer.style.height = `${rect.height}px`;
  while (layer.children.length < items.length) {
    const el = document.createElement('div');
    el.className = 'drill-badge';
    el.innerHTML = `<div class="drill-badge__spin"><svg viewBox="0 0 ${DRILL_BADGE_W} ${DRILL_BADGE_H}" aria-hidden="true"><path d="${DRILL_BADGE_PATH}"></path></svg><span></span></div>`;
    layer.append(el);
  }
  for (let i = 0; i < layer.children.length; i += 1) {
    const el = layer.children[i];
    const item = items[i];
    if (!item) {
      el.hidden = true;
      continue;
    }
    el.hidden = false;
    const width = crewReadoutPx(item.mul);
    const height = width * (DRILL_BADGE_H / DRILL_BADGE_W);
    const scale = item.scale || 1;
    el.style.width = `${width * scale}px`;
    el.style.height = `${height * scale}px`;
    el.style.transform = `translate(${item.cx - width * scale / 2}px, ${item.cy - height * scale * DRILL_BADGE_CY}px)`;
    el.querySelector('svg').style.transform = `rotate(${(item.angle || 0) + (item.spin || 0)}rad)`;
    el.classList.toggle('is-hollow', !!item.hollow);
    el.classList.toggle('is-shaking', !!item.shaking);
    const zoom = Math.max(0, Math.min(1, item.mul - 1));
    el.querySelector('path').style.strokeWidth = String(5.2 + zoom * 1.82);
    const span = el.querySelector('span');
    span.textContent = item.hollow ? '' : String(item.value);
    span.style.fontSize = `${crewReadoutFont(item.mul, scale)}px`;
  }
}

function drawDrillBadge(_ctx, cx, cy, value, mul, hollow, angle, shaking, scale, spin) {
  drillBadgeQueue.push({
    cx, cy, value, mul, hollow, angle, shaking: !!shaking, scale: scale || 1, spin: spin || 0,
  });
}

let hpBadgeQueue = [];

function hpBadgeWidth(mul) {
  return crewReadoutPx(mul);
}

function hpAnchor(ch, mul) {
  const center = hexCenter(ch.col, ch.row);
  const screen = worldToScreen(center.x, center.y);
  const radius = HEX_R * view.scale;
  const angle = crewMirrored(ch) ? 0 : Math.PI;
  const size = hpBadgeWidth(mul);
  const dist = Math.max(radius * 0.48, radius - size * 0.5);
  return {
    x: screen.x + Math.cos(angle) * dist,
    y: screen.y + Math.sin(angle) * dist,
  };
}

function roundedHexPath(cx, cy, r, corner = 5.5) {
  const pts = [];
  for (let i = 0; i < 6; i += 1) {
    const a = (i * Math.PI) / 3 - Math.PI / 6;
    pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
  }
  const c = Math.min(corner, r * 0.26);
  let d = '';
  for (let i = 0; i < 6; i += 1) {
    const prev = pts[(i + 5) % 6];
    const curr = pts[i];
    const next = pts[(i + 1) % 6];
    const toPrev = [prev[0] - curr[0], prev[1] - curr[1]];
    const toNext = [next[0] - curr[0], next[1] - curr[1]];
    const lp = Math.hypot(toPrev[0], toPrev[1]) || 1;
    const ln = Math.hypot(toNext[0], toNext[1]) || 1;
    const p1 = [curr[0] + (toPrev[0] / lp) * c, curr[1] + (toPrev[1] / lp) * c];
    const p2 = [curr[0] + (toNext[0] / ln) * c, curr[1] + (toNext[1] / ln) * c];
    d += i === 0
      ? `M${p1[0].toFixed(2)} ${p1[1].toFixed(2)}`
      : `L${p1[0].toFixed(2)} ${p1[1].toFixed(2)}`;
    d += `Q${curr[0].toFixed(2)} ${curr[1].toFixed(2)} ${p2[0].toFixed(2)} ${p2[1].toFixed(2)}`;
  }
  return `${d}Z`;
}

function hpWedgePath(cx, cy, r, index, scale = 1, gap = 0) {
  const step = Math.PI / 3;
  const a0 = index * step - Math.PI / 6 + gap;
  const a1 = (index + 1) * step - Math.PI / 6 - gap;
  const rr = r * scale;
  const hub = gap > 0 ? rr * 0.1 : 0;
  const mid = (a0 + a1) / 2;
  const x0 = cx + hub * Math.cos(mid);
  const y0 = cy + hub * Math.sin(mid);
  const x1 = cx + rr * Math.cos(a0);
  const y1 = cy + rr * Math.sin(a0);
  const x2 = cx + rr * Math.cos(a1);
  const y2 = cy + rr * Math.sin(a1);
  return `M${x0.toFixed(2)} ${y0.toFixed(2)}L${x1.toFixed(2)} ${y1.toFixed(2)}L${x2.toFixed(2)} ${y2.toFixed(2)}Z`;
}

function hpBadgeMarkup(hp, maxHp, strokeW) {
  const cur = Math.max(0, Math.round(hp));
  const max = Math.max(1, Math.round(maxHp));
  const baseCount = Math.min(6, max);
  const overCount = Math.max(0, max - 6);
  const cx = 48;
  const cy = 48;
  const hexR = 40;
  const triR = 31.5;
  const parts = [
    `<path class="hp-badge__hex" d="${roundedHexPath(cx, cy, hexR)}" stroke-width="${strokeW.toFixed(2)}"></path>`,
  ];
  for (let i = 0; i < baseCount; i += 1) {
    const live = i < Math.min(cur, 6);
    parts.push(
      `<path class="hp-badge__seg${live ? ' is-live' : ' is-spent'}" d="${hpWedgePath(cx, cy, triR, i)}"></path>`,
    );
  }
  for (let i = 0; i < overCount; i += 1) {
    const live = cur > 6 + i;
    parts.push(
      `<path class="hp-badge__seg hp-badge__seg--over${live ? ' is-live' : ' is-spent'}" d="${hpWedgePath(cx, cy, triR, i, 0.58, 0.055)}"></path>`,
    );
  }
  return `<div class="hp-badge__body"><svg viewBox="0 0 96 96" role="img" aria-label="HP ${cur} of ${max}">${parts.join('')}</svg></div>`;
}

function hpBadgeLayer() {
  let layer = document.getElementById('hpBadges');
  if (!layer) {
    layer = document.createElement('div');
    layer.id = 'hpBadges';
    layer.hidden = true;
    document.body.append(layer);
  }
  return layer;
}

function hideHpBadges() {
  const layer = document.getElementById('hpBadges');
  if (layer) layer.hidden = true;
  hpBadgeQueue = [];
}

function queueHpBadges(mul, focusRock, first, last) {
  for (const ch of crewList()) {
    if (crewIsLeaving(ch.uid)) continue;
    if (!cellShown(ch.col, ch.row, focusRock, first, last)) continue;
    const spot = hpAnchor(ch, mul);
    const showing = digAnim && digAnim.uid === ch.uid;
    const value = showing ? digAnim.hpShown : ch.hp;
    hpBadgeQueue.push({
      cx: spot.x,
      cy: spot.y,
      value,
      maxHp: ch.maxHp || DEFS[ch.defId]?.hp || 1,
      mul,
      shake: showing && !!digAnim.heartShake,
    });
  }
}

function syncHpBadges() {
  const layer = hpBadgeLayer();
  const items = hpBadgeQueue;
  hpBadgeQueue = [];
  if (!state || gameScreen.hidden) {
    layer.hidden = true;
    return;
  }
  const rect = viewEl.getBoundingClientRect();
  layer.hidden = false;
  layer.style.left = `${rect.left}px`;
  layer.style.top = `${rect.top}px`;
  layer.style.width = `${rect.width}px`;
  layer.style.height = `${rect.height}px`;
  while (layer.children.length < items.length) {
    const el = document.createElement('div');
    el.className = 'hp-badge';
    el.innerHTML = hpBadgeMarkup(0, 1, 5.2);
    layer.append(el);
  }
  for (let i = 0; i < layer.children.length; i += 1) {
    const el = layer.children[i];
    const item = items[i];
    if (!item) {
      el.hidden = true;
      continue;
    }
    el.hidden = false;
    const zoom = Math.max(0, Math.min(1, item.mul - 1));
    const strokeW = 5.2 + zoom * 1.82;
    const sig = `${item.value}|${item.maxHp}|${strokeW.toFixed(2)}`;
    if (el.dataset.hpSig !== sig) {
      el.dataset.hpSig = sig;
      el.innerHTML = hpBadgeMarkup(item.value, item.maxHp, strokeW);
    }
    const width = hpBadgeWidth(item.mul);
    el.style.width = `${width}px`;
    el.style.height = `${width}px`;
    el.style.transform = `translate(${item.cx - width / 2}px, ${item.cy - width / 2}px)`;
    el.classList.toggle('is-shaking', !!item.shake);
  }
}

function digFace(rock, side) {
  if (depthShown(rock, side) > 0) return side;
  if (coreDrawOpen(rock) && depthShown(rock, 'core') > 0) return 'core';
  const other = side === 'top' ? 'bottom' : 'top';
  if (depthShown(rock, other) > 0) return other;
  return side;
}

function digAnchor(ch, rock) {
  const crewC = hexCenter(ch.col, ch.row);
  const rockC = hexCenter(rock.col, rock.row);
  const toward = vnorm(vsub(rockC, crewC));
  return {
    screen: worldToScreen((crewC.x + rockC.x) / 2, (crewC.y + rockC.y) / 2),
    angle: Math.atan2(toward.y, toward.x) + Math.PI / 2,
  };
}

function vadd(a, b) {
  return { x: a.x + b.x, y: a.y + b.y };
}

function vsub(a, b) {
  return { x: a.x - b.x, y: a.y - b.y };
}

function vmul(a, s) {
  return { x: a.x * s, y: a.y * s };
}

function vdot(a, b) {
  return a.x * b.x + a.y * b.y;
}

function vnorm(a) {
  const len = Math.hypot(a.x, a.y) || 1;
  return { x: a.x / len, y: a.y / len };
}

function crewRel(rock, ch) {
  let dir = dirBetween(rock.col, rock.row, ch.col, ch.row);
  if (dir < 0) {
    const target = hexCenter(ch.col, ch.row);
    let bestD = Infinity;
    dir = 0;
    for (let i = 0; i < DIR_NAMES.length; i++) {
      const [dc, dr] = dirDelta(rock.col, DIR_NAMES[i]);
      const next = hexCenter(rock.col + dc, rock.row + dr);
      const dist = Math.hypot(next.x - target.x, next.y - target.y);
      if (dist < bestD) {
        bestD = dist;
        dir = i;
      }
    }
  }
  return (dir - rock.facing + 6) % 6;
}

function flankOf(rel) {
  if (rel === 1 || rel === 2) return -1;
  if (rel === 5 || rel === 4) return 1;
  return 0;
}

function faceFrame(layout, face, rel) {
  const own = rel === 0 || rel === 1 || rel === 5 ? 1 : -1;
  const sign = face === 'bottom' ? -1 : face === 'top' ? 1 : own;
  const axis = { x: layout.north.x * sign, y: layout.north.y * sign };
  const perp = { x: -layout.north.y, y: layout.north.x };
  const center = face === 'core'
    ? { x: layout.core.x, y: layout.core.y }
    : { x: layout.core.x + axis.x * layout.shift, y: layout.core.y + axis.y * layout.shift };
  return { axis, perp, center };
}

function departDir(badge, crewAt, frame, flank) {
  const fromCrew = vnorm(vsub(badge, crewAt));
  const outward = vnorm(vsub(badge, frame.center));
  let dir = vadd(fromCrew, vmul(outward, 1.15));
  if (vdot(dir, frame.axis) < 0.2) dir = vadd(dir, vmul(frame.axis, 1));
  if (flank) dir = vadd(dir, vmul(frame.perp, flank * 0.35));
  return vnorm(dir);
}

function digCurve(from, to, away, enter, handle) {
  const dist = Math.hypot(to.x - from.x, to.y - from.y) || 1;
  const pull = handle ?? Math.min(dist * 0.46, Math.max(22, dist * 0.34));
  return {
    p0: from,
    p1: { x: from.x + away.x * pull, y: from.y + away.y * pull },
    p2: { x: to.x - enter.x * pull, y: to.y - enter.y * pull },
    p3: to,
  };
}

function bezierPoint(curve, t) {
  const u = 1 - t;
  const a = u * u * u;
  const b = 3 * u * u * t;
  const c = 3 * u * t * t;
  const d = t * t * t;
  return {
    x: a * curve.p0.x + b * curve.p1.x + c * curve.p2.x + d * curve.p3.x,
    y: a * curve.p0.y + b * curve.p1.y + c * curve.p2.y + d * curve.p3.y,
  };
}

function strokeDigCurve(ctx, curve) {
  ctx.save();
  ctx.lineCap = 'round';
  ctx.strokeStyle = 'rgba(126, 240, 255, 0.35)';
  ctx.lineWidth = 4.5;
  ctx.shadowColor = '#7ef0ff';
  ctx.shadowBlur = 10;
  ctx.beginPath();
  ctx.moveTo(curve.p0.x, curve.p0.y);
  ctx.bezierCurveTo(curve.p1.x, curve.p1.y, curve.p2.x, curve.p2.y, curve.p3.x, curve.p3.y);
  ctx.stroke();
  ctx.shadowBlur = 6;
  ctx.strokeStyle = '#d8fbff';
  ctx.lineWidth = 1.4;
  ctx.stroke();
  ctx.restore();
}

function curveFor(ch, rock, face, radius) {
  const center = hexCenter(rock.col, rock.row);
  const screen = worldToScreen(center.x, center.y);
  const layout = depthLayout(rock, screen, radius);
  const rel = crewRel(rock, ch);
  const flank = flankOf(rel);
  const frame = faceFrame(layout, face, rel);
  const point = face === 'core' ? layout.core : layout[face];
  const anchor = digAnchor(ch, rock);
  const from = anchor.screen;
  let start = vnorm(vsub(point, from));
  let enter = start;
  let handle;
  if (flank !== 0) {
    const crewC = hexCenter(ch.col, ch.row);
    start = departDir(from, worldToScreen(crewC.x, crewC.y), frame, flank);
    const ang = 0.16 * flank;
    enter = vnorm({
      x: -frame.axis.x * Math.cos(ang) + frame.perp.x * Math.sin(ang),
      y: -frame.axis.y * Math.cos(ang) + frame.perp.y * Math.sin(ang),
    });
    const dist = Math.hypot(point.x - from.x, point.y - from.y) || 1;
    handle = Math.max(layout.r * 0.95, Math.min(dist * 0.8, 64));
  }
  return {
    anchor: { screen: from, away: start, angle: anchor.angle },
    layout,
    point,
    curve: digCurve(from, point, start, enter, handle),
  };
}

function strokeRockCurves(ctx, rock, radius, mul, focusRock, first, last) {
  for (const ch of crewList()) {
    if (ch.asteroidKey !== rock.key) continue;
    if (!cellShown(ch.col, ch.row, focusRock, first, last)) continue;
    const face = digFace(rock, crewSide(rock, ch));
    strokeDigCurve(ctx, curveFor(ch, rock, face, radius).curve);
  }
}

function drawDigFlash(ctx, x, y, value, font, alpha) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.beginPath();
  ctx.arc(x, y, font * 0.95, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(216, 251, 255, 0.9)';
  ctx.shadowColor = '#7ef0ff';
  ctx.shadowBlur = 18;
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#041018';
  ctx.font = numFont(font > 18 ? 16 : 8);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(value), x, y + 1);
  ctx.restore();
}

function drawDigLinks(ctx, radius, mul, focusRock, first, last) {
  const now = performance.now();
  for (let i = digAnims.length - 1; i >= 0; i--) {
    const anim = digAnims[i];
    if (now - anim.t0 > digAnimSpan(anim) + 40) digAnims.splice(i, 1);
  }
  const traveling = new Set();
  for (const anim of digAnims) {
    if (now - anim.t0 < anim.travel) traveling.add(anim.uid);
  }
  const links = [];
  for (const ch of crewList()) {
    if (crewIsLeaving(ch.uid)) continue;
    if (!cellShown(ch.col, ch.row, focusRock, first, last)) continue;
    const host = state.asteroids.get(ch.asteroidKey);
    if (!host) continue;
    const side = crewSide(host, ch);
    const face = digFace(host, side);
    links.push({ ch, rock: host, face, orb: true, hollow: traveling.has(ch.uid) });
  }
  for (const anim of digAnims) {
    const ch = state.crew.get(anim.uid);
    const rock = state.asteroids.get(anim.rockKey);
    if (!ch || !rock || !scanDone(rock)) continue;
    const age = now - anim.t0;
    if (age >= anim.travel + anim.flash) continue;
    const face = anim.zones.some((zone) => zone.key === anim.side)
      ? anim.side
      : (anim.zones.some((zone) => zone.key === 'core') ? 'core' : anim.zones[0].key);
    if (face === 'core' && !coreVisible(rock)) continue;
    const travelingNow = age < anim.travel;
    links.push({
      ch,
      rock,
      face,
      flight: travelingNow ? age / anim.travel : null,
      flash: !travelingNow,
      amount: anim.amount,
    });
  }
  for (const link of links) link.drawn = curveFor(link.ch, link.rock, link.face, radius);
  for (const link of links) {
    if (!link.orb) continue;
    const drawn = link.drawn;
    let digValue = mainAmount(link.ch);
    let digShake = false;
    let cx = drawn.anchor.screen.x;
    let cy = drawn.anchor.screen.y;
    let scale = 1;
    let spin = 0;
    if (digAnim && digAnim.uid === link.ch.uid) {
      const pose = digBadgePose();
      if (pose) {
        digValue = digAnim.playerShown;
        cx = pose.x;
        cy = pose.y;
        scale = pose.scale;
        const delta = POINT_RIGHT - drawn.anchor.angle;
        spin = reduceMotion ? delta : pose.turn * (Math.PI * 4 + delta);
        digShake = pose.shake;
      }
    }
    drawDrillBadge(ctx, cx, cy, digValue, mul, link.hollow, drawn.anchor.angle, digShake, scale, spin);
  }
  const incoming = hoverCrew();
  if (incoming?.asteroidKey && cellShown(incoming.col, incoming.row, focusRock, first, last)) {
    const host = state.asteroids.get(incoming.asteroidKey);
    if (host) {
      const anchor = digAnchor(incoming, host);
      drawDrillBadge(ctx, anchor.screen.x, anchor.screen.y, mainAmount(incoming), mul, false, anchor.angle);
    }
  }
  for (const link of links) {
    if (link.flight == null || !link.drawn) continue;
    const spot = bezierPoint(link.drawn.curve, easeOut(Math.min(1, link.flight)));
    drawDrillBadge(ctx, spot.x, spot.y, link.amount, mul, false, link.drawn.anchor.angle);
  }
  for (const link of links) {
    if (!link.flash || !link.drawn) continue;
    const animAge = digAnims.find((anim) => anim.uid === link.ch.uid && anim.rockKey === link.rock.key);
    const flash = animAge ? (now - animAge.t0 - animAge.travel) / animAge.flash : 1;
    drawDigFlash(ctx, link.drawn.point.x, link.drawn.point.y, depthShown(link.rock, link.face), link.drawn.layout.font, Math.sin(Math.min(1, flash) * Math.PI));
  }
}

function drawEmptySlot(ctx, x, y, size, label, hot, face) {
  roundRect(ctx, x, y, size, size, size * 0.16);
  ctx.fillStyle = hot ? 'rgba(32, 24, 14, 0.94)' : 'rgba(8, 12, 20, 0.62)';
  ctx.fill();
  ctx.setLineDash([Math.max(2, size * 0.08), Math.max(2, size * 0.06)]);
  ctx.lineWidth = Math.max(1, size * 0.045);
  ctx.strokeStyle = hot ? '#e4c48a' : 'rgba(255,255,255,0.5)';
  ctx.stroke();
  ctx.setLineDash([]);
  if (face) {
    drawPips(ctx, x, y, size, face, hot ? 'rgba(244, 241, 232, 1)' : 'rgba(244, 241, 232, 0.72)');
  } else if (size >= 26 && label) {
    ctx.fillStyle = '#f4f1e8';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    let px = Math.max(12, size * 0.36);
    ctx.font = `700 ${px}px Trebuchet MS, sans-serif`;
    const limit = size * 0.9;
    while (px > 9 && ctx.measureText(label).width > limit) {
      px -= 1;
      ctx.font = `700 ${px}px Trebuchet MS, sans-serif`;
    }
    ctx.fillText(label, x + size / 2, y + size / 2);
  }
}

function rowBoxes(cx, cy, count, size, gap) {
  const total = count * size + Math.max(0, count - 1) * gap;
  const x0 = cx - total / 2;
  const y = cy - size / 2;
  const boxes = [];
  for (let i = 0; i < count; i++) boxes.push({ x: x0 + i * (size + gap), y, w: size, h: size });
  return boxes;
}

function crewDiceLayout(screen, count) {
  const radius = HEX_R * view.scale;
  const { lineDy, size } = slotRowMetrics(radius, count, false);
  const hexHeight = Math.sin(Math.PI / 3) * radius * 2;
  return { radius, size, baseTop: screen.y + lineDy - size / 2 + hexHeight * 0.05 };
}

function hexHalfWidth(dy, radius) {
  const limit = Math.sin(Math.PI / 3) * radius;
  const ady = Math.min(limit, Math.abs(dy));
  return radius * (1 - 0.5 * ady / limit);
}

const slotSprings = new Map();

function hideSlotLayer() {
  const canvas = document.getElementById('slotLayer');
  if (canvas) canvas.hidden = true;
}

function slotContext() {
  let canvas = document.getElementById('slotLayer');
  if (!canvas) {
    canvas = document.createElement('canvas');
    canvas.id = 'slotLayer';
    document.body.append(canvas);
  }
  canvas.hidden = false;
  const rect = viewEl.getBoundingClientRect();
  canvas.style.left = `${rect.left}px`;
  canvas.style.top = `${rect.top}px`;
  canvas.style.width = `${rect.width}px`;
  canvas.style.height = `${rect.height}px`;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = Math.max(1, Math.floor(rect.width * dpr));
  const h = Math.max(1, Math.floor(rect.height * dpr));
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, rect.width, rect.height);
  return ctx;
}
let slotClock = 0;

function springStep(dt) {
  return 1 - Math.exp(-18 * dt);
}

function springNorm(key, target, dt) {
  let cur = slotSprings.get(key);
  if (!cur) cur = { nx: target.nx, ny: target.ny, ns: target.ns };
  const blend = springStep(dt);
  cur.nx += (target.nx - cur.nx) * blend;
  cur.ny += (target.ny - cur.ny) * blend;
  cur.ns += (target.ns - cur.ns) * blend;
  slotSprings.set(key, cur);
  return cur;
}

function normOf(screen, radius, box) {
  return {
    nx: (box.x + box.w / 2 - screen.x) / radius,
    ny: (box.y + box.h / 2 - screen.y) / radius,
    ns: box.w / radius,
  };
}

function screenOf(screen, radius, norm) {
  const w = norm.ns * radius;
  return {
    x: screen.x + norm.nx * radius - w / 2,
    y: screen.y + norm.ny * radius - w / 2,
    w,
    h: w,
  };
}

function slotRowMetrics(radius, count, raised) {
  const limit = Math.sin(Math.PI / 3) * radius;
  const lineDy = raised ? 0 : limit * 0.5;
  const inset = radius * 0.03;
  const gapRatio = 0.08;
  let lo = 0;
  let hi = Math.max(0, (limit - Math.abs(lineDy)) * 2);
  for (let i = 0; i < 22; i++) {
    const size = (lo + hi) / 2;
    const gap = size * gapRatio;
    const halfSpan = (count * size + Math.max(0, count - 1) * gap) / 2;
    const top = lineDy - size / 2;
    const bot = lineDy + size / 2;
    const fits = Math.abs(top) <= limit - inset
      && Math.abs(bot) <= limit - inset
      && hexHalfWidth(top, radius) - inset >= halfSpan
      && hexHalfWidth(bot, radius) - inset >= halfSpan;
    if (fits) lo = size;
    else hi = size;
  }
  return { lineDy, size: lo, gap: lo * gapRatio };
}

function layoutTokenBoxes(screen, radius, count, raised) {
  const { lineDy, size, gap } = slotRowMetrics(radius, count, raised);
  const total = count * size + Math.max(0, count - 1) * gap;
  let x = screen.x - total / 2;
  const y = screen.y + lineDy - size / 2;
  const boxes = [];
  for (let i = 0; i < count; i++) {
    boxes.push({ x, y, w: size, h: size });
    x += size + gap;
  }
  return boxes;
}

function crewTokens(ch, dragDie) {
  const def = DEFS[ch.defId];
  if (ch.drillUsed && def.pattern === 'straight' && ch.spentFaces?.length) {
    return ch.spentFaces.map((face) => ({
      key: `${ch.uid}:f${face}`,
      face: null,
      filled: false,
      hot: false,
      slotIndex: 0,
      dieId: null,
      label: '',
    }));
  }
  const placed = [];
  ch.slots.forEach((id) => {
    if (!id) return;
    const die = state.dice.get(id);
    if (die) placed.push(die.value);
  });
  const empty = ch.slots.findIndex((id) => !id);
  if (def.pattern === 'straight' && placed.length && empty >= 0) {
    let faces = straightFaces(ch.slots.length, placed);
    if (dragDie && zoneAllows(dragDie, ch.col)) {
      const narrowed = straightFaces(ch.slots.length, placed.concat(dragDie.value));
      if (narrowed.length) faces = narrowed;
    }
    return faces.map((face) => {
      const slotIndex = ch.slots.findIndex((id) => id && state.dice.get(id)?.value === face);
      const filled = slotIndex >= 0;
      const hot = !filled && !!dragDie && dragDie.value === face && zoneAllows(dragDie, ch.col) && slotAccepts(ch, empty, dragDie);
      return {
        key: `${ch.uid}:f${face}`,
        face,
        filled,
        hot,
        slotIndex: filled ? slotIndex : empty,
        dieId: filled ? ch.slots[slotIndex] : null,
        label: String(face),
      };
    });
  }
  return ch.slots.map((id, index) => ({
    key: `${ch.uid}:s${index}`,
    face: null,
    filled: !!id,
    hot: !id && !!dragDie && zoneAllows(dragDie, ch.col) && slotAccepts(ch, index, dragDie),
    slotIndex: index,
    dieId: id,
    label: def.pattern === 'counter'
      ? (id || ch.drillUsed ? '' : `${Math.max(0, def.threshold - placed.reduce((sum, value) => sum + value, 0))}+`)
      : def.pattern === 'exact'
        ? String(def.faces[index])
        : (SLOT_LABELS[def.pattern]?.[index] || 'X'),
  }));
}

function drawOverlay() {
  const ctx = octx;
  ctx.clearRect(0, 0, view.cssW, view.cssH);
  hits = [];
  drillBadgeQueue = [];
  hpBadgeQueue = [];
  if (!state || state.mode === 'astrium') {
    hideSlotLayer();
    hidePhaseLayer();
    hideDrillBadges();
    hideHpBadges();
    return;
  }
  const radius = HEX_R * view.scale;
  const { first, last } = columnWindow();
  const focusRock = state.openKey ? state.asteroids.get(state.openKey) : null;
  const legal = drag && drag.kind === 'card' ? drag.legal : [];
  const dragDie = drag && drag.kind === 'die' ? state.dice.get(drag.dieId) : null;
  const col0 = focusRock ? focusRock.col - 1 : first;
  const col1 = focusRock ? focusRock.col + 1 : last;

  const band = bandFor(activeZone());
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  if (band) {
    for (let col = col0; col <= col1; col++) {
      if (col < band.first || col > band.last) continue;
      for (let row = 0; row < ROW_COUNT; row++) {
        if (!cellShown(col, row, focusRock, first, last)) continue;
        const center = hexCenter(col, row);
        const screen = worldToScreen(center.x, center.y);
        traceHex(ctx, screen.x, screen.y, radius);
        ctx.fillStyle = 'rgba(228, 196, 138, 0.22)';
        ctx.fill();
      }
    }
  }
  for (let col = col0; col <= col1; col++) {
    for (let row = 0; row < ROW_COUNT; row++) {
      if (!cellShown(col, row, focusRock, first, last)) continue;
      const center = hexCenter(col, row);
      const screen = worldToScreen(center.x, center.y);
      const rock = state.asteroids.get(keyOf(col, row));
      const spot = legal.find((item) => item.col === col && item.row === row);
      if (spot) {
        traceHex(ctx, screen.x, screen.y, radius);
        const hot = drag.hover && drag.hover.col === col && drag.hover.row === row;
        ctx.fillStyle = rarityUi(spot.host.rarity);
        ctx.globalAlpha = hot ? 0.55 : 0.28;
        ctx.fill();
        ctx.globalAlpha = 1;
        if (hot) {
          ctx.lineWidth = 3;
          ctx.strokeStyle = '#e4c48a';
          ctx.stroke();
        }
      }
      if (rock && !meshes.has(rock.key)) {
        ctx.fillStyle = rockScouted(rock) ? rarityUi(rock.rarity) : (sideOpen(rock, 'top') ? mineralById[rock.topMineral].hex : (sideOpen(rock, 'bottom') ? mineralById[rock.bottomMineral].hex : HIDDEN_ROCK));
        ctx.globalAlpha = 0.35;
        ctx.beginPath();
        ctx.arc(screen.x, screen.y, radius * 0.28, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
      }
    }
  }
  const range = dragRange();
  if (range) {
    for (const cell of cellsInRange(range.col, range.row, range.range)) {
      if (!cellShown(cell.col, cell.row, focusRock, first, last)) continue;
      const center = hexCenter(cell.col, cell.row);
      const screen = worldToScreen(center.x, center.y);
      traceHex(ctx, screen.x, screen.y, radius);
      ctx.fillStyle = 'rgba(186, 220, 255, 0.16)';
      ctx.fill();
    }
  }
  drawHexGrid(ctx, col0, col1, focusRock, first, last);
  for (const spot of legal) {
    if (!cellShown(spot.col, spot.row, focusRock, first, last)) continue;
    const center = hexCenter(spot.col, spot.row);
    const screen = worldToScreen(center.x, center.y);
    traceHex(ctx, screen.x, screen.y, radius);
    ctx.strokeStyle = rarityUi(spot.host.rarity);
    ctx.lineWidth = 2.5;
    ctx.stroke();
  }
  if (focusRock && cellShown(focusRock.col, focusRock.row, focusRock, first, last)) {
    const center = hexCenter(focusRock.col, focusRock.row);
    const screen = worldToScreen(center.x, center.y);
    traceHex(ctx, screen.x, screen.y, radius);
    ctx.strokeStyle = '#f4f1e8';
    ctx.lineWidth = 2.5;
    ctx.stroke();
  }

  for (const sat of state.satellites.values()) {
    if (!cellShown(sat.col, sat.row, focusRock, first, last)) continue;
    const center = hexCenter(sat.col, sat.row);
    const screen = worldToScreen(center.x, center.y);
    traceHex(ctx, screen.x, screen.y, radius * 0.72);
    ctx.strokeStyle = '#7ef0ff';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = '#d8fbff';
    ctx.font = `700 ${Math.max(11, radius * 0.28)}px Trebuchet MS, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('SAT', screen.x, screen.y);
  }

  const beltScale = beltFrame().scale || view.scale;
  const badgeMul = drillBadgeMul(beltScale);
  for (const rock of state.asteroids.values()) {
    if (!cellShown(rock.col, rock.row, focusRock, first, last)) continue;
    const center = hexCenter(rock.col, rock.row);
    const screen = worldToScreen(center.x, center.y);
    if (range && !rock.scouted) {
      const dist = hexDistance(range.col, range.row, rock.col, rock.row);
      if (dist > 0 && dist <= range.range) drawRetina(ctx, screen.x, screen.y, radius * 0.82);
    }
    drawDepths(ctx, rock, screen, radius, badgeMul, focusRock, first, last);
    const scan = scanAnims.find((anim) => anim.key === rock.key);
    if (scan) {
      const t = (performance.now() - scan.t0) / SCAN_RADAR;
      drawRadar(ctx, screen.x, screen.y, radius * 0.78, t);
    }
  }
  stepScanAnims(performance.now());

  const drawnKeys = new Set();
  const slotDt = slotClock ? Math.min(0.05, (performance.now() - slotClock) / 1000) : 0.016;
  const slots = slotContext();
  for (const ch of crewList()) {
    if (crewIsLeaving(ch.uid)) continue;
    if (!cellShown(ch.col, ch.row, focusRock, first, last)) continue;
    const center = hexCenter(ch.col, ch.row);
    const screen = worldToScreen(center.x, center.y);
    const def = DEFS[ch.defId];
    if (!spritesReady) {
      const crew = CREW[ch.color];
      ctx.beginPath();
      ctx.arc(screen.x, screen.y, radius * 0.34, 0, Math.PI * 2);
      ctx.fillStyle = crew.hex;
      ctx.fill();
      if (ch.asteroidKey === state.openKey) {
        ctx.strokeStyle = '#f4f1e8';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
      ctx.fillStyle = crew.ink;
      ctx.font = `700 ${Math.max(12, view.scale * 0.22)}px Trebuchet MS, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(def.glyph, screen.x, screen.y + 1);
      ctx.textBaseline = 'alphabetic';
    }
    if (ch.drillUsed) {
      slots.save();
      slots.filter = 'grayscale(1) brightness(0.62)';
    }
    const tokens = crewTokens(ch, ch.drillUsed ? null : dragDie);
    for (const token of tokens) drawnKeys.add(token.key);
    const raised = !ch.drillUsed && tokens.some((token) => token.hot);
    const targets = layoutTokenBoxes(screen, radius, tokens.length, raised);
    const drawn = tokens.map((token, index) => {
      const norm = springNorm(token.key, normOf(screen, radius, targets[index]), slotDt);
      return { ...token, ...screenOf(screen, radius, norm) };
    });
    drawn.sort((a, b) => Number(a.hot) - Number(b.hot));
    for (const box of drawn) {
      if (box.filled) {
        const die = state.dice.get(box.dieId);
        if (die) drawDieFace(slots, box.x, box.y, box.w, die.value);
        if (!ch.drillUsed) hits.push({ x: box.x, y: box.y, w: box.w, h: box.h, kind: 'die', dieId: box.dieId, placed: true });
      } else if (box.face) {
        drawEmptySlot(slots, box.x, box.y, box.w, '', box.hot, box.face);
        if (!ch.drillUsed) hits.push({ x: box.x, y: box.y, w: box.w, h: box.h, kind: 'slot', charUid: ch.uid, slotIndex: box.slotIndex, face: box.face });
      } else {
        drawEmptySlot(slots, box.x, box.y, box.w, box.label, box.hot);
        if (!ch.drillUsed) hits.push({ x: box.x, y: box.y, w: box.w, h: box.h, kind: 'slot', charUid: ch.uid, slotIndex: box.slotIndex });
      }
    }
    if (ch.drillUsed) slots.restore();
  }
  drawDigLinks(slots, radius, badgeMul, focusRock, first, last);
  slotClock = performance.now();
  for (const key of slotSprings.keys()) {
    if (!drawnKeys.has(key)) slotSprings.delete(key);
  }
  drawPhase(focusRock, first, last);
  drawBoardThreats(ctx, radius, first, last);
  queueHpBadges(badgeMul, focusRock, first, last);
  syncDrillBadges();
  syncHpBadges();
}

function drawIncomingMark(ctx, x, y, radius) {
  const disc = Math.max(8, radius * 0.26);
  const now = performance.now();
  const spin = reduceMotion ? 0 : now * 0.0016;
  const cycle = reduceMotion ? 1 : (now % 1100) / 1100;
  const grown = 1 - (1 - cycle) ** 2;
  ctx.save();
  ctx.translate(x, y);
  ctx.beginPath();
  ctx.arc(0, 0, disc, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(90, 16, 18, 0.92)';
  ctx.fill();
  ctx.rotate(spin);
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#ff4d4d';
  ctx.lineCap = 'butt';
  const gap = 0.28;
  const sweep = (Math.PI * 2) / 6 - gap;
  for (let i = 0; i < 6; i++) {
    const start = (i * Math.PI * 2) / 6 + gap / 2;
    ctx.beginPath();
    ctx.arc(0, 0, disc, start, start + sweep);
    ctx.stroke();
  }
  ctx.rotate(-spin);
  ctx.globalAlpha = 0.22 + grown * 0.78;
  ctx.fillStyle = '#ff4d4d';
  ctx.font = `700 ${Math.max(11, radius * 0.32) * (0.78 + grown * 0.22)}px Trebuchet MS, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('!', 0, 1);
  ctx.restore();
}

function drawBoardThreats(ctx, radius, first, last) {
  const focusRock = state.openKey ? state.asteroids.get(state.openKey) : null;
  const mark = (col, row) => worldToScreen(hexCenter(col, row).x, hexCenter(col, row).y);
  for (const warning of state.warnings.values()) {
    if (!cellShown(warning.col, warning.row, focusRock, first, last)) continue;
    const spot = mark(warning.col, warning.row);
    drawIncomingMark(ctx, spot.x, spot.y, radius);
  }
  ensureShipIcons();
  const liveKeys = new Set();
  const attack = state.attack;
  const attackKey = attackInFlight() ? attack.enemyKey : null;
  for (const enemy of state.enemies.values()) {
    liveKeys.add(enemy.key);
    syncEnemyMesh(enemy);
    if (!cellShown(enemy.col, enemy.row, focusRock, first, last)) continue;
    const spot = mark(enemy.col, enemy.row);
    const focused = state.openEnemy === enemy.key || attackKey === enemy.key;
    if (focused) {
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = '#f4f1e8';
      traceHex(ctx, spot.x, spot.y, radius * 0.78);
      ctx.stroke();
    }
    drawEnemyHpBar(ctx, spot.x, spot.y + radius * 0.62, radius * 1.2, enemy);
  }
  if (state.enemyMeshes) {
    for (const key of [...state.enemyMeshes.keys()]) {
      if (!liveKeys.has(key)) removeEnemyMesh(key);
    }
  }
  const enemyKey = state.openEnemy || attackKey;
  const enemy = enemyKey ? state.enemies.get(enemyKey) : null;
  if (!enemy) return;
  const showWedges = !!state.openEnemy || attackInFlight();
  if (!showWedges) return;
  for (const cell of wedgesAround(enemy.col, enemy.row)) {
    if (!cellShown(cell.col, cell.row, null, first, last)) continue;
    const spot = mark(cell.col, cell.row);
    const weapon = weaponOf(state.weapons.installed[cell.wedge]);
    const picked = attack?.picked.includes(cell.wedge);
    const spent = !weaponHasAmmo(weapon);
    const color = highlightColor(weapon);
    traceHex(ctx, spot.x, spot.y, radius * 0.72);
    ctx.fillStyle = picked ? 'rgba(228, 196, 138, 0.35)' : 'rgba(8, 12, 20, 0.55)';
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = spent ? 'rgba(255,255,255,0.25)' : color;
    ctx.stroke();
    const damage = weaponBaseDamage(weapon, state.weapons.level);
    drawAmmoSprites(ctx, spot.x, spot.y - radius * 0.28, radius * 0.55, weapon);
    ctx.fillStyle = spent ? 'rgba(255,255,255,0.45)' : '#fff';
    ctx.font = `700 ${Math.max(11, radius * 0.2)}px Trebuchet MS, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`✸ ${damage}`, spot.x, spot.y + radius * 0.22);
    if (attack?.phase === 'choose' && !spent) {
      hits.push({ x: spot.x - radius * 0.7, y: spot.y - radius * 0.7, w: radius * 1.4, h: radius * 1.4, kind: 'missile', wedge: cell.wedge });
    }
    const rolls = attack?.rolls.filter((item) => item.wedge === cell.wedge) || [];
    // Wedges 0–2 (top / top-right / bottom-right) sit dice to the right; 3–5 to the left.
    const side = cell.wedge <= 2 ? 1 : -1;
    rolls.forEach((roll, index) => {
      const here = hexCenter(cell.col, cell.row);
      const age = Math.min(1, (performance.now() - roll.t0) / 700);
      const spread = (index - (rolls.length - 1) / 2) * HEX_R * 0.32;
      const out = worldToScreen(
        here.x + side * HEX_R * 0.95 * age,
        here.y + spread,
      );
      const spinning = attack.phase === 'rolling' && age < 1;
      const face = spinning ? 1 + Math.floor((performance.now() / 70) % 6) : roll.value;
      const size = Math.max(20, radius * 0.38);
      drawDieFace(ctx, out.x - size / 2, out.y - size / 2, size, face);
      if (spent) {
        ctx.fillStyle = 'rgba(40,44,52,0.55)';
        ctx.fillRect(out.x - size / 2, out.y - size / 2, size, size);
      }
    });
  }
}

function drawEnemyHpBar(ctx, x, y, width, enemy) {
  const h = Math.max(6, width * 0.08);
  const left = x - width / 2;
  const pct = enemy.maxHp > 0 ? enemy.hp / enemy.maxHp : 0;
  ctx.fillStyle = '#1c2433';
  ctx.fillRect(left, y, width, h);
  ctx.fillStyle = '#ff5a5a';
  ctx.fillRect(left, y, width * pct, h);
  for (const mark of HP_MARKS) {
    const mx = left + width * (mark / 100);
    ctx.fillStyle = enemy.markings?.[mark] ? 'rgba(255,255,255,0.9)' : 'rgba(255,255,255,0.2)';
    ctx.fillRect(mx - 1, y - 1, 2, h + 2);
  }
  ctx.fillStyle = '#fff';
  ctx.font = `700 ${Math.max(9, width * 0.11)}px Trebuchet MS, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillText(`${enemy.hp}/${enemy.maxHp}`, x, y + h + 2);
}

function drawAmmoSprites(ctx, x, y, size, weapon) {
  const w = weaponOf(weapon);
  const casing = !w.oreType && w.id !== 'basic';
  const icon = missileIcon(w.model ?? 0, { casing });
  const gap = size * 0.08;
  const total = w.maxAmmo || AMMO_DEFAULT;
  const startX = x - (total * size + (total - 1) * gap) / 2;
  for (let i = 0; i < total; i++) {
    const spent = i >= w.ammo;
    const dx = startX + i * (size + gap);
    if (icon?.complete) {
      if (spent) ctx.filter = 'grayscale(1) brightness(0.55)';
      ctx.drawImage(icon, dx, y - size / 2, size, size);
      ctx.filter = 'none';
    } else {
      ctx.fillStyle = spent ? 'rgba(120,120,120,0.45)' : highlightColor(w);
      ctx.beginPath();
      ctx.ellipse(dx + size / 2, y, size * 0.28, size * 0.42, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function hidePhaseLayer() {
  const canvas = document.getElementById('phaseLayer');
  if (canvas) canvas.hidden = true;
}

function phaseContext() {
  let canvas = document.getElementById('phaseLayer');
  if (!canvas) {
    canvas = document.createElement('canvas');
    canvas.id = 'phaseLayer';
    document.body.append(canvas);
  }
  canvas.hidden = false;
  const rect = viewEl.getBoundingClientRect();
  canvas.style.left = `${rect.left}px`;
  canvas.style.top = `${rect.top}px`;
  canvas.style.width = `${rect.width}px`;
  canvas.style.height = `${rect.height}px`;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = Math.max(1, Math.floor(rect.width * dpr));
  const h = Math.max(1, Math.floor(rect.height * dpr));
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, rect.width, rect.height);
  return ctx;
}

function wrapLines(ctx, text, maxWidth) {
  const words = String(text).split(' ');
  const lines = [];
  let line = '';
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (line && ctx.measureText(next).width > maxWidth) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  if (line) lines.push(line);
  return lines.slice(0, 3);
}

const PORTRAIT = { w: 77, h: 85, x: -7, y: 4, frame: 52 };
const spriteImages = new Map();

function fitText(ctx, text, maxWidth) {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let cut = text;
  while (cut.length > 1 && ctx.measureText(`${cut}…`).width > maxWidth) cut = cut.slice(0, -1);
  return `${cut}…`;
}

function drawPortraitFrame(ctx, x, y, border, color) {
  const size = PORTRAIT.frame;
  roundRect(ctx, x, y, size, size, 8);
  ctx.save();
  ctx.clip();
  ctx.fillStyle = '#090c12';
  ctx.fillRect(x, y, size, size);
  const body = color && spriteImages.get(BODY_SRC[color]);
  const head = spriteImages.get('img/h0.png');
  if (body) ctx.drawImage(body, x + PORTRAIT.x, y + PORTRAIT.y, PORTRAIT.w, PORTRAIT.h);
  if (head && color) ctx.drawImage(head, x + PORTRAIT.x, y + PORTRAIT.y, PORTRAIT.w, PORTRAIT.h);
  ctx.restore();
  ctx.lineWidth = 2;
  ctx.strokeStyle = border;
  roundRect(ctx, x, y, size, size, 8);
  ctx.stroke();
}

function drawMarkFrame(ctx, x, y, border, mark) {
  drawPortraitFrame(ctx, x, y, border, null);
  ctx.fillStyle = '#f4f1e8';
  ctx.font = '700 24px Trebuchet MS, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(mark, x + PORTRAIT.frame / 2, y + PORTRAIT.frame / 2 + 1);
}

function drawSlotRow(ctx, x, y, marks, power, maxX) {
  let cursor = x;
  ctx.font = '700 11px Trebuchet MS, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const mark of marks) {
    const w = Math.max(20, ctx.measureText(mark).width + 8);
    if (cursor + w > maxX - 36) break;
    roundRect(ctx, cursor, y, w, 20, 5);
    ctx.setLineDash([2, 2]);
    ctx.lineWidth = 1;
    ctx.strokeStyle = 'rgba(255,255,255,0.5)';
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = '#f4f1e8';
    ctx.fillText(mark, cursor + w / 2, y + 10);
    cursor += w + 4;
  }
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#8e97a8';
  ctx.font = '700 13px Trebuchet MS, sans-serif';
  const gtW = ctx.measureText('>').width;
  ctx.fillText('>', cursor + 1, y + 10);
  ctx.fillStyle = '#e4c48a';
  ctx.font = '800 16px Trebuchet MS, sans-serif';
  ctx.fillText(String(power), cursor + gtW + 6, y + 10);
}

function drawOfferCard(ctx, box, item) {
  const s = Math.min(box.w / OFFER_W, box.h / OFFER_H);
  ctx.save();
  ctx.translate(box.x + (box.w - OFFER_W * s) / 2, box.y + (box.h - OFFER_H * s) / 2);
  ctx.scale(s, s);
  paintOfferCard(ctx, item);
  ctx.restore();
}

function paintOfferCard(ctx, item) {
  const box = { x: 0, y: 0, w: OFFER_W, h: OFFER_H };
  roundRect(ctx, box.x, box.y, box.w, box.h, 8);
  ctx.fillStyle = 'rgba(16, 22, 34, 0.96)';
  ctx.fill();
  ctx.lineWidth = 1;
  ctx.strokeStyle = 'rgba(255,255,255,0.12)';
  ctx.stroke();
  const frameX = box.x + 7;
  const frameY = box.y + (box.h - PORTRAIT.frame) / 2;
  if (item.color) drawPortraitFrame(ctx, frameX, frameY, item.frame, item.color);
  else drawMarkFrame(ctx, frameX, frameY, item.frame, item.mark);
  const textX = frameX + PORTRAIT.frame + 10;
  const textR = box.x + box.w - 10;
  const priceLabel = /^\d+$/.test(item.price) ? `$${item.price}` : item.price;
  const timerLabel = `⏳ ${item.origin ?? 0}`;
  ctx.textBaseline = 'middle';
  ctx.font = '600 12px "Segoe UI Emoji", "Segoe UI", Trebuchet MS, sans-serif';
  const timerW = ctx.measureText(timerLabel).width;
  ctx.font = '700 15px Trebuchet MS, sans-serif';
  const priceW = ctx.measureText(priceLabel).width;
  ctx.textAlign = 'left';
  ctx.fillStyle = '#f4f1e8';
  ctx.fillText(fitText(ctx, item.title, textR - textX - priceW - 8), textX, box.y + 18);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#e4c48a';
  ctx.fillText(priceLabel, textR, box.y + 18);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#8e97a8';
  ctx.font = '600 14px Trebuchet MS, sans-serif';
  if (item.slots) {
    ctx.fillText(fitText(ctx, item.subtitle, textR - textX), textX, box.y + 36);
    drawSlotRow(ctx, textX, box.y + 46, item.slots, item.power, textR - timerW - 8);
  } else {
    wrapLines(ctx, item.subtitle, textR - textX).slice(0, 2).forEach((line, index) => {
      ctx.fillText(line, textX, box.y + 38 + index * 16);
    });
  }
  if (item.done) {
    roundRect(ctx, box.x, box.y, box.w, box.h, 8);
    ctx.fillStyle = 'rgba(6, 8, 12, 0.55)';
    ctx.fill();
    ctx.textAlign = 'center';
    ctx.fillStyle = '#f4f1e8';
    ctx.font = '700 14px Trebuchet MS, sans-serif';
    ctx.fillText('Claimed', box.x + box.w / 2, box.y + box.h / 2);
  }
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#7ef0ff';
  ctx.font = '600 12px "Segoe UI Emoji", "Segoe UI", Trebuchet MS, sans-serif';
  ctx.fillText(timerLabel, textR, box.y + box.h - 12);
}

let offerMotion = null;
const OFFER_W = 260;
const OFFER_H = 68;
const OFFER_MOVE = 780;

function offerSpotItems(spot) {
  const items = [];
  if (spot.offer) {
    items.push({
      uid: `astrium:${spot.key}`,
      type: 'astrium',
      key: spot.key,
      title: 'Astrium',
      subtitle: `Claim ${spot.offer.astrium.amount}`,
      mark: '✦',
      frame: '#e4c48a',
      price: 'Free',
      done: spot.offer.astrium.claimed,
    });
    spot.offer.relics.forEach((relic, index) => {
      const info = RELICS[relic.id];
      items.push({
        uid: `relic:${spot.key}:${index}`,
        type: 'relic',
        key: spot.key,
        index,
        title: info.name,
        subtitle: info.effect,
        mark: info.emoji,
        frame: '#e4c48a',
        price: String(relicPrice(relic.id)),
        done: relic.bought,
      });
    });
  }
  if (spot.hires) {
    spot.hires.forEach((hire, index) => {
      const def = DEFS[hire.defId];
      items.push({
        uid: `hire:${spot.key}:${index}`,
        type: 'hire',
        key: spot.key,
        index,
        title: def.name,
        subtitle: abilityName(def.ability),
        color: hire.color,
        frame: CREW[hire.color].hex,
        slots: slotMarks(def),
        power: def.base,
        price: String(hire.price),
        done: hire.hired,
      });
    });
  }
  return items;
}

function assignOfferGrid(cards) {
  const gap = 12;
  const margin = 12;
  const areaH = fitHeight();
  const availW = Math.max(OFFER_W, view.cssW - margin * 2);
  const cols = Math.max(1, Math.min(cards.length, Math.floor((availW + gap) / (OFFER_W + gap))));
  const rows = Math.ceil(cards.length / cols);
  const rowGap = 12;
  const blockH = rows * OFFER_H + (rows - 1) * rowGap;
  const y0 = Math.max(margin, (areaH - blockH) / 2);
  cards.forEach((card, index) => {
    const col = index % cols;
    const row = Math.floor(index / cols);
    const rowCount = Math.min(cols, cards.length - row * cols);
    const step = rowCount === 1 ? 0 : (availW - OFFER_W) / (rowCount - 1);
    const x0 = rowCount === 1 ? margin + (availW - OFFER_W) / 2 : margin;
    card.fromX = x0 + col * step;
    card.fromY = y0 + row * (OFFER_H + rowGap);
  });
}

function offerLayout() {
  const cols = ACTIVE_COLS + 4;
  const rows = ROW_COUNT;
  const gap = 4;
  const bounds = hexWorldYBounds(0, ROW_COUNT - 1);
  const topLeft = worldToScreen(hexCenter(state.cameraCol, 0).x - HEX_R, bounds.minY);
  const botRight = worldToScreen(hexCenter(state.cameraCol + ACTIVE_COLS - 1, 0).x + HEX_R, bounds.maxY);
  const w = Math.max(1, botRight.x - topLeft.x);
  const h = Math.max(1, botRight.y - topLeft.y);
  return {
    x: topLeft.x,
    y: topLeft.y,
    cols,
    rows,
    gap,
    cellW: w / cols,
    cellH: h / rows,
  };
}

function offerSpanFree(taken, row, col) {
  for (let i = 0; i < 4; i++) if (taken[row][col + i]) return false;
  return true;
}

function offerSpanTake(taken, row, col) {
  for (let i = 0; i < 4; i++) taken[row][col + i] = true;
}

function claimOfferSlot(taken, originRow, originCol, cols, rows, sameRowOnly) {
  const row0 = Math.max(0, Math.min(rows - 1, originRow));
  const lastRow = sameRowOnly ? row0 : rows - 1;
  for (let row = row0; row <= lastRow; row++) {
    for (let col = 0; col + 4 <= cols; col++) {
      const lag = (row - row0) * cols + (col - originCol);
      if (lag < 0) continue;
      if (!offerSpanFree(taken, row, col)) continue;
      offerSpanTake(taken, row, col);
      return { row, col, lag };
    }
  }
  if (sameRowOnly) return null;
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col + 4 <= cols; col++) {
      if (!offerSpanFree(taken, row, col)) continue;
      offerSpanTake(taken, row, col);
      return { row, col, lag: Math.max(0, (row - row0) * cols + (col - originCol)) };
    }
  }
  return {
    row: row0,
    col: Math.max(0, Math.min(originCol, cols - 4)),
    lag: 0,
  };
}

function placeOffersInTable(groups) {
  const table = offerLayout();
  const taken = Array.from({ length: table.rows }, () => Array(table.cols).fill(false));
  const ordered = [...groups].sort((a, b) => a.row - b.row || a.col - b.col);
  for (const group of ordered) {
    const originCol = Math.max(0, group.col - state.cameraCol);
    const slot = claimOfferSlot(taken, group.row, originCol, table.cols, table.rows, true)
      || claimOfferSlot(taken, group.row, originCol, table.cols, table.rows, false);
    const box = offerSlotBox(table, slot);
    const count = Math.max(1, group.items.length);
    const gap = count > 1 ? table.gap : 0;
    const innerH = Math.max(1, (box.h - gap * (count - 1)) / count);
    group.items.forEach((item, index) => {
      item.origin = originCol;
      item.homeX = box.x;
      item.homeY = box.y + index * (innerH + gap);
      item.homeW = box.w;
      item.homeH = innerH;
    });
  }
}

function offerSlotBox(table, slot) {
  return {
    x: table.x + slot.col * table.cellW + table.gap / 2,
    y: table.y + slot.row * table.cellH + table.gap / 2,
    w: Math.max(1, table.cellW * 4 - table.gap),
    h: Math.max(1, table.cellH - table.gap),
  };
}

function ensureOfferMotion(groups) {
  const cards = groups.flatMap((group) => group.items);
  const sig = `${view.cssW}x${Math.round(fitHeight())}|${state.cameraCol}|${cards.map((card) => card.uid).join(',')}`;
  if (offerMotion && offerMotion.sig === sig) return offerMotion;
  assignOfferGrid(cards);
  placeOffersInTable(groups);
  for (const card of cards) {
    card.toX = card.homeX;
    card.toY = card.homeY;
  }
  offerMotion = { sig, t0: performance.now(), cards };
  return offerMotion;
}

function drawPhase(focusRock, first, last) {
  if (!state || state.mode !== 'astrium' || state.shop) {
    hidePhaseLayer();
    offerMotion = null;
    return;
  }
  const ctx = phaseContext();
  const radius = HEX_R * view.scale;
  ctx.fillStyle = 'rgba(6, 8, 14, 0.72)';
  ctx.fillRect(0, 0, view.cssW, view.cssH);
  const holes = [];
  for (const rock of state.asteroids.values()) {
    if (!rock.cracked || !cellShown(rock.col, rock.row, focusRock, first, last)) continue;
    holes.push(rock);
  }
  for (const sat of state.satellites.values()) {
    if (!cellShown(sat.col, sat.row, focusRock, first, last)) continue;
    holes.push(sat);
  }
  ctx.globalCompositeOperation = 'destination-out';
  for (const spot of holes) {
    const center = hexCenter(spot.col, spot.row);
    const screen = worldToScreen(center.x, center.y);
    traceHex(ctx, screen.x, screen.y, radius * 1.08);
    ctx.fill();
  }
  ctx.globalCompositeOperation = 'source-over';
  holes.sort((a, b) => a.col - b.col || a.row - b.row);
  const groups = holes.map((spot) => ({
    col: spot.col,
    row: spot.row,
    items: offerSpotItems(spot),
  })).filter((group) => group.items.length);
  if (!groups.length) return;
  const motion = ensureOfferMotion(groups);
  const live = new Map(groups.flatMap((group) => group.items).map((item) => [item.uid, item]));
  const t = reduceMotion ? 1 : Math.min(1, (performance.now() - motion.t0) / OFFER_MOVE);
  const eased = easeOut(t);
  const placed = motion.cards.map((card) => {
    const item = live.get(card.uid) || card;
    const w = OFFER_W + ((card.homeW || OFFER_W) - OFFER_W) * eased;
    const h = OFFER_H + ((card.homeH || OFFER_H) - OFFER_H) * eased;
    return {
      ...item,
      origin: card.origin,
      x: card.fromX + (card.toX - card.fromX) * eased,
      y: card.fromY + (card.toY - card.fromY) * eased,
      w,
      h,
    };
  });
  for (const card of placed) {
    const box = { x: card.x, y: card.y, w: card.w, h: card.h };
    drawOfferCard(ctx, box, card);
    if (!card.done) hits.push({ ...box, kind: 'offer', ...card });
  }
}

function claimOffer(hit) {
  if (hit.type === 'astrium') {
    const rock = state.asteroids.get(hit.key);
    if (!rock?.offer || rock.offer.astrium.claimed) return;
    rock.offer.astrium.claimed = true;
    state.astrium += rock.offer.astrium.amount;
    pushLog(`Claimed ${rock.offer.astrium.amount} Astrium`);
  } else if (hit.type === 'relic') {
    const rock = state.asteroids.get(hit.key);
    const offer = rock?.offer?.relics[hit.index];
    if (!offer || offer.bought) return;
    const price = relicPrice(offer.id);
    if (state.astrium < price) {
      pushLog(`Need ${price} Astrium`);
      markDirty();
      return;
    }
    if (state.cargo.length >= CARGO_SLOTS) {
      pushLog('Cargo is full');
      markDirty();
      return;
    }
    state.astrium -= price;
    offer.bought = true;
    state.cargo.push({ uid: `r${seq++}`, id: offer.id, bearer: null });
    pushLog(`Bought ${RELICS[offer.id].name}`);
  } else if (hit.type === 'hire') {
    const sat = state.satellites.get(hit.key);
    const hire = sat?.hires[hit.index];
    if (!hire || hire.hired) return;
    if (state.astrium < hire.price) {
      pushLog(`Need ${hire.price} Astrium`);
      markDirty();
      return;
    }
    state.astrium -= hire.price;
    hire.hired = true;
    state.discard.push({ uid: `c${seq++}`, defId: hire.defId, color: hire.color });
    pushLog(`Hired ${DEFS[hire.defId].name} · sent to discard`);
  }
  markDirty();
}

function offerPending() {
  const { first, last } = columnWindow();
  for (const rock of state.asteroids.values()) {
    if (!rock.offer || rock.col < first || rock.col > last) continue;
    if (!rock.offer.astrium.claimed || rock.offer.relics.some((relic) => !relic.bought)) return true;
  }
  for (const sat of state.satellites.values()) {
    if (sat.col < first || sat.col > last) continue;
    if (sat.hires.some((hire) => !hire.hired)) return true;
  }
  return false;
}

function mustExtract() {
  const edge = state.cameraCol + 1;
  return crewList().some((ch) => {
    if (ch.hp <= 0) return false;
    const rock = state.asteroids.get(ch.asteroidKey);
    return rock && !rock.closed && rock.col < edge;
  });
}

function buyExtract(id) {
  const extract = state.extract;
  const rock = extract && state.asteroids.get(extract.key);
  if (!rock) return;
  const offer = extractOffers(rock, extract).find((item) => item.id === id);
  if (!offer || extract.bought[id] || extract.drills - extract.spent < offer.cost) return;
  extract.spent += offer.cost;
  extract.bought[id] = true;
  extract.confirm = false;
  if (id === 'astrium') {
    state.astrium += rock.found.astrium;
    pushLog(`Extract · +${amountText(rock.found.astrium)} Astrium`);
  } else if (id === 'amenity') {
    grantTrack(state.amenity, rock.found.amenity);
    pushLog(`Amenity +${amountText(rock.found.amenity)} · level ${state.amenity.level}`);
  } else if (id === 'cpu') {
    grantTrack(state.cpu, rock.found.cpu);
    pushLog(`CPU +${amountText(rock.found.cpu)} · level ${state.cpu.level}`);
  }
}

function closeExtract(force) {
  const extract = state.extract;
  const rock = extract && state.asteroids.get(extract.key);
  if (!extract || !rock) {
    state.extract = null;
    return;
  }
  const left = extract.drills - extract.spent;
  const pending = extractOffers(rock, extract).some((offer) => !extract.bought[offer.id] && left >= offer.cost);
  if (pending && !force) {
    extract.confirm = true;
    return;
  }
  state.extract = null;
  rock.closed = true;
  if (departAnim) finishDepart();
  departAnim = { rockKey: rock.key, phase: digAnim ? 'dig' : 'zoom' };
  if (!digAnim) beginDepartZoom();
}

function beginDepartZoom() {
  if (!departAnim) return;
  departAnim.phase = 'zoom';
  state.openKey = null;
  beginFocus(beltFrame(), 'depart');
  markDirty();
}

function beginCrewDepart() {
  if (!departAnim || departAnim.phase === 'leave') return;
  const rock = state.asteroids.get(departAnim.rockKey);
  const crew = rock ? livingOn(rock) : [];
  departAnim.uids = crew.map((ch) => ch.uid);
  departAnim.phase = 'leave';
  departAnim.t0 = performance.now();
  departAnim.dur = reduceMotion ? 140 : 720;
  if (!crew.length) finishDepart();
}

function finishDepart() {
  const anim = departAnim;
  departAnim = null;
  if (!anim || !state) return;
  let sent = 0;
  for (const uid of anim.uids || []) {
    const ch = state.crew.get(uid);
    if (!ch) continue;
    discardCrew(ch);
    sent += 1;
  }
  if (sent) pushLog('Crew return to the discard.');
  markDirty();
}

function stepDepart(now) {
  if (!departAnim || !state) return;
  if (departAnim.phase === 'dig') {
    if (digAnim) return;
    beginDepartZoom();
    return;
  }
  if (departAnim.phase === 'zoom') {
    if (focusAnim?.tag === 'depart') return;
    beginCrewDepart();
    return;
  }
  if (now - departAnim.t0 >= departAnim.dur) finishDepart();
}

function crewIsLeaving(uid) {
  return !!(departAnim && departAnim.phase === 'leave' && departAnim.uids?.includes(uid));
}

function departPose(ch, now) {
  const crewC = hexCenter(ch.col, ch.row);
  const t = Math.min(1, (now - departAnim.t0) / departAnim.dur);
  const eased = easeOut(t);
  const rock = state.asteroids.get(ch.asteroidKey);
  let dir = { x: 0, y: -1 };
  if (rock) {
    const away = vsub(crewC, hexCenter(rock.col, rock.row));
    if (Math.hypot(away.x, away.y) > 0.01) dir = vnorm(away);
  }
  const fade = Math.max(0, (t - 0.28) / 0.72);
  return {
    x: crewC.x + dir.x * eased * 1.85,
    y: crewC.y + dir.y * eased * 1.85,
    opacity: 1 - fade,
  };
}

function stockShop() {
  return buildShop(state);
}

function buyShop(row, index) {
  purchaseShop(state, row, index, {
    cargoSlots: CARGO_SLOTS,
    nextUid: (prefix) => `${prefix}${seq++}`,
    pushLog,
  });
}

function retireCrew(uid) {
  retireCrewCard(state, uid, { amountText, pushLog });
}

function shopThisRound() {
  return isShopRound(state);
}

function shopWaitText() {
  return shopWaitLabel(state);
}

function beginAstrium() {
  if (!state || state.mode !== 'play' || !shopThisRound()) return;
  if (departAnim) return;
  cancelDrag();
  closeDigPop();
  if (!state.shop) state.shop = stockShop();
  state.mode = 'astrium';
  state.openKey = null;
  state.openEnemy = null;
  if (state.attack?.phase === 'ready') state.attack = null;
  focusAnim = null;
  applyFrame(beltFrame());
  markDirty();
}

function dieFaceHtml(value) {
  const on = new Set(PIP_CELLS[value] || []);
  const pips = Array.from({ length: 9 }, (_, index) => `<i class="${on.has(index) ? 'is-on' : ''}"></i>`).join('');
  return `<span class="die-face" aria-hidden="true">${pips}</span>`;
}

function dieHtml(die, placed) {
  return `<button type="button" class="die" data-die="${die.id}" data-placed="${placed ? '1' : '0'}" data-locked="${die.locked ? '1' : '0'}" aria-label="Die showing ${die.value}">${dieFaceHtml(die.value)}</button>`;
}

function compositionText(rock) {
  const top = sideOpen(rock, 'top') ? mineralById[rock.topMineral].name : null;
  const bottom = sideOpen(rock, 'bottom') ? mineralById[rock.bottomMineral].name : null;
  if (!top && !bottom) return 'UNKNOWN';
  if (top && bottom) return top === bottom ? top : `${top} / ${bottom}`;
  return `${top || bottom} / UNKNOWN`;
}

function digProgressText(rock) {
  const total = rock.deckSize || rock.deck.length;
  const dug = Math.max(0, total - rock.deck.length);
  return `${dug}/${total}`;
}

function hexBox(col, row) {
  const center = hexCenter(col, row);
  const screen = worldToScreen(center.x, center.y);
  const radius = HEX_R * view.scale;
  return { x: screen.x - radius, y: screen.y - radius, w: radius * 2, h: radius * 2 };
}

function mapHover(px, py) {
  for (const ch of crewList()) {
    const actor = crewActors.get(ch.uid);
    if (!actor || actor.el.hidden) continue;
    const w = SPRITE_W * actor.scale;
    const h = SPRITE_H * actor.scale;
    if (px >= actor.x && px <= actor.x + w && py >= actor.y && py <= actor.y + h) {
      return { kind: 'crew', crew: ch, box: { x: actor.x, y: actor.y, w, h } };
    }
  }
  const hex = hexAt(px, py);
  if (!hex) return null;
  const { first, last } = columnWindow();
  const focusRock = state.openKey ? state.asteroids.get(state.openKey) : null;
  if (!cellShown(hex.col, hex.row, focusRock, first, last)) return null;
  const ch = crewAt(hex.col, hex.row);
  if (ch) return { kind: 'crew', crew: ch, box: hexBox(hex.col, hex.row) };
  const rock = state.asteroids.get(keyOf(hex.col, hex.row));
  if (rock) return { kind: 'rock', rock, box: hexBox(hex.col, hex.row) };
  const warning = state.warnings?.get(keyOf(hex.col, hex.row));
  if (warning) return { kind: 'warning', warning, box: hexBox(hex.col, hex.row) };
  return null;
}

function placeMapTip(tip, box) {
  const view = overlay.getBoundingClientRect();
  const gap = 16;
  tip.style.left = '0px';
  tip.style.top = '0px';
  const size = tip.getBoundingClientRect();
  const anchorLeft = view.left + box.x;
  const anchorTop = view.top + box.y;
  let left = anchorLeft + box.w + gap;
  let top = anchorTop + box.h / 2 - size.height / 2;
  if (left + size.width > window.innerWidth - 8) left = anchorLeft - gap - size.width;
  if (top < 8) top = 8;
  if (top + size.height > window.innerHeight - 8) top = Math.max(8, window.innerHeight - 8 - size.height);
  tip.style.left = `${left}px`;
  tip.style.top = `${top}px`;
}

function mapTipHtml(hover) {
  if (hover.kind === 'crew') {
    const def = DEFS[hover.crew.defId];
    return `<p class="map-tip__name">${esc(def.name)}</p>${crewTypesLine(def)}<p>${esc(def.ability)}</p><p>Power ${mainAmount(hover.crew)}</p><p>HP ${hover.crew.hp}/${hover.crew.maxHp}</p>`;
  }
  if (hover.kind === 'warning') {
    return `<p class="map-tip__name">Incoming Enemy Detected!</p>`;
  }
  return `<p class="map-tip__name">${esc(compositionText(hover.rock))}</p><p>Dig ${digProgressText(hover.rock)}</p>`;
}

function mapTipId(hover) {
  if (hover.kind === 'crew') return `c:${hover.crew.uid}`;
  if (hover.kind === 'warning') return `w:${hover.warning.key}`;
  return `r:${hover.rock.key}`;
}

function mapTipSignature(hover, id) {
  if (hover.kind === 'crew') {
    const types = (DEFS[hover.crew.defId]?.types || []).join(',');
    return `${id}:${mainAmount(hover.crew)}:${hover.crew.hp}:${hover.crew.maxHp}:${types}`;
  }
  if (hover.kind === 'warning') return id;
  return `${id}:${compositionText(hover.rock)}:${digProgressText(hover.rock)}`;
}

function clearMapTip(full) {
  const tip = document.getElementById('mapTip');
  if (tip) tip.hidden = true;
  mapTipSig = '';
  mapTipHold = null;
  if (full) mapTipGhost = null;
}

function syncMapTip() {
  const tip = document.getElementById('mapTip');
  if (!tip) return;
  const now = performance.now();
  if (!state || state.mode !== 'play' || drag || openPile || state.craftOpen || gameScreen.hidden) {
    clearMapTip(true);
    return;
  }
  const onOverlay = !!(mapPointer && document.elementFromPoint(mapPointer.x, mapPointer.y) === overlay);
  let hover = null;
  if (onOverlay) {
    const point = localPoint({ clientX: mapPointer.x, clientY: mapPointer.y });
    hover = mapHover(point.x, point.y);
  }

  if (!hover) {
    if (!tip.hidden && !mapTipGhost) {
      mapTipGhost = {
        left: tip.style.left,
        top: tip.style.top,
        hideAt: now + 1000,
        expireAt: now + 2000,
      };
    }
    if (mapTipGhost) {
      if (now < mapTipGhost.hideAt) {
        tip.hidden = false;
        tip.style.left = mapTipGhost.left;
        tip.style.top = mapTipGhost.top;
        return;
      }
      if (now < mapTipGhost.expireAt) {
        tip.hidden = true;
        mapTipHold = null;
        return;
      }
      clearMapTip(true);
      return;
    }
    tip.hidden = true;
    mapTipSig = '';
    mapTipHold = null;
    return;
  }

  const id = mapTipId(hover);
  const graceReopen = mapTipGhost && tip.hidden && now < mapTipGhost.expireAt;
  const persistLive = mapTipGhost && !tip.hidden && now < mapTipGhost.hideAt;
  if (persistLive) mapTipGhost = null;

  if (graceReopen) {
    const remembered = { left: mapTipGhost.left, top: mapTipGhost.top };
    mapTipGhost = null;
    mapTipHold = { id, t0: now - 1000 };
    const sig = mapTipSignature(hover, id);
    if (sig !== mapTipSig) {
      mapTipSig = sig;
      tip.innerHTML = mapTipHtml(hover);
    }
    tip.hidden = false;
    tip.style.left = remembered.left;
    tip.style.top = remembered.top;
    return;
  }

  if (!mapTipHold || mapTipHold.id !== id) {
    mapTipHold = { id, t0: now };
    tip.hidden = true;
    return;
  }
  if (now - mapTipHold.t0 < 1000) {
    tip.hidden = true;
    return;
  }
  const sig = mapTipSignature(hover, id);
  if (sig !== mapTipSig) {
    mapTipSig = sig;
    tip.innerHTML = mapTipHtml(hover);
  }
  tip.hidden = false;
  placeMapTip(tip, hover.box);
}

function hitAt(px, py) {
  for (let i = hits.length - 1; i >= 0; i--) {
    const hit = hits[i];
    if (px >= hit.x && px <= hit.x + hit.w && py >= hit.y && py <= hit.y + hit.h) return hit;
  }
  return null;
}

function enemyMeterHtml(enemy) {
  const pct = enemy.maxHp > 0 ? (100 * enemy.hp) / enemy.maxHp : 0;
  const ticks = HP_MARKS.map((mark) => {
    const on = enemy.markings?.[mark] ? ' is-live' : ' is-spent';
    return `<i class="meter__tick${on}" style="left:${mark}%" title="${mark}%"></i>`;
  }).join('');
  const tiers = HP_MARKS.map((mark) => {
    const done = !enemy.markings?.[mark];
    return `<li class="${done ? 'is-done' : ''}">${mark}%</li>`;
  }).join('');
  return `
    <div class="meter" aria-label="Enemy HP">
      <div class="meter__fill" style="width:${pct}%;background:#ff5a5a"></div>
      ${ticks}
    </div>
    <ul class="tiers">${tiers}</ul>
    <p class="muted">HP ${enemy.hp} / ${enemy.maxHp}</p>
  `;
}

function attackActionHtml() {
  const attack = state?.attack;
  const enemyKey = state?.openEnemy || attack?.enemyKey;
  const enemy = enemyKey ? state.enemies.get(enemyKey) : null;
  if (!enemy || !attack) return '';
  const picked = attack.picked?.length || 0;
  if (attack.phase === 'ready' && state.openEnemy === enemy.key) {
    const blocked = state.attackedEnemies?.has(enemy.key)
      ? 'Already attacked'
      : (!anyWeaponHasAmmo(state.weapons) ? 'No ammo' : '');
    if (blocked) return `<span class="focus-attack__note">${esc(blocked)}</span>`;
    return `<button type="button" data-attack-start ${canAttackEnemy(enemy.key) ? '' : 'disabled'}>Attack!</button>`;
  }
  if (attack.phase === 'choose') {
    const hold = Math.min(1, (attack.holdMs || 0) / SKIP_HOLD_MS);
    return `
      <button type="button" data-attack-fire ${picked ? '' : 'disabled'}>Fire ${picked || ''}</button>
      <button type="button" class="hold-skip" data-skip-hold>
        <span class="hold-skip__fill" style="width:${(hold * 100).toFixed(1)}%"></span>
        <span class="hold-skip__label">Hold to Skip</span>
      </button>
    `;
  }
  if (attack.phase === 'rolling') return `<span class="focus-attack__note">Rolling…</span>`;
  return '';
}

function renderFocusAttack() {
  const slot = document.getElementById('focusAttack');
  const back = document.getElementById('focusBack');
  if (!slot || !back) return;
  const focused = !!(state?.openEnemy || state?.openKey);
  const midAttack = attackInFlight();
  const showNav = focused || midAttack;
  focusNav.hidden = !showNav;
  back.hidden = !focused;
  const html = attackActionHtml();
  slot.hidden = !html;
  slot.innerHTML = html;
}

function renderFocus() {
  renderFocusAttack();
  const enemy = state?.openEnemy ? state.enemies.get(state.openEnemy) : null;
  if (enemy) {
    focusInfo.hidden = false;
    const attack = state.attack;
    const activatedValues = attack?.phase === 'choose'
      ? attack.rolls.filter((roll) => attack.picked.includes(roll.wedge)).map((roll) => roll.value)
      : [];
    const pair = activatedValues.length >= 2 && attackHasPair(activatedValues);
    const trio = activatedValues.length >= 3 && attackHasTrio(activatedValues);
    const notes = [
      attack?.phase === 'choose' ? 'Choose weapons to attack.' : '',
      pair ? 'Pair ready' : '',
      trio ? 'Trio ready' : '',
    ].filter(Boolean).join(' · ');
    focusInfo.innerHTML = `
      <div class="focus-info__head"><strong>${esc(enemy.name)} ${enemy.level}</strong></div>
      ${enemyMeterHtml(enemy)}
      ${notes ? `<p class="muted">${esc(notes)}</p>` : ''}
    `;
    return;
  }
  const rock = state?.openKey ? state.asteroids.get(state.openKey) : null;
  focusInfo.hidden = !rock;
  if (!rock) {
    scrollDrawn = false;
    return;
  }
  const oreTile = (mineral) => (
    `<span class="store" data-ore style="--ink:${mineral.hex}" title="${esc(mineral.name)}">${oreIconMarkup(mineral)}</span>`
  );
  const scouted = rockScouted(rock);
  const openIds = [];
  if (sideOpen(rock, 'top')) openIds.push(rock.topMineral);
  if (sideOpen(rock, 'bottom') && !openIds.includes(rock.bottomMineral)) openIds.push(rock.bottomMineral);
  const minerals = openIds.map((id) => oreTile(mineralById[id])).join('');
  const crewLine = livingOn(rock).map((ch) => `${DEFS[ch.defId].name} ${ch.hp}/${ch.maxHp}`).join(', ');
  const traits = scouted
    ? [`Level ${rock.level} ${rock.band}`, rock.qualifiers.map(qualifierLabel).join(', ')].filter(Boolean).join(' · ')
    : '';
  const detail = [traits, crewLine].filter(Boolean).join(' · ');
  focusInfo.innerHTML = `
    <div class="focus-info__head">
      <strong>${scouted ? `Level ${rock.level}` : 'Asteroid'}</strong>
    </div>
    ${minerals ? `<div class="focus-ores">${minerals}</div>` : ''}
    ${detail ? `<p class="muted">${esc(detail)}</p>` : ''}
  `;
}

function extractOffers(rock, extract) {
  const left = extract.drills - extract.spent;
  const offers = [];
  if (rock.found.astrium > 0) {
    offers.push({ id: 'astrium', cost: 1, label: `Astrium ${amountText(rock.found.astrium)}`, affordable: left >= 1 });
  }
  if (rock.found.amenity >= 3) {
    offers.push({ id: 'amenity', cost: 2, label: `Amenity +${amountText(rock.found.amenity)}`, affordable: left >= 2 });
  }
  if (rock.found.cpu >= 3) {
    offers.push({ id: 'cpu', cost: 2, label: `CPU +${amountText(rock.found.cpu)}`, affordable: left >= 2 });
  }
  return offers;
}

const DIG_FLY = 720;
const DIG_SHAKE = 420;
const DIG_BADGE_HOLD = 200;
const DIG_BADGE_EXIT = 160;
const DIG_DRAW = 340;
const DIG_ORE = 560;
const POINT_RIGHT = Math.PI / 2;
const DIG_HAZARD = 520;
const DIG_HIT_LAG = 200;
const DIG_SORT = 420;
const DIG_STAGGER = 70;
const DIG_CARD_W = 52;
const DIG_CARD_H = 64;

function digPileKey(card) {
  if (card.kind === 'ore') return `ore:${card.mineral}`;
  return card.kind;
}

function digCardView(card) {
  if (card.kind === 'hazard') return { name: 'Hazard', value: '−1', color: '#e23d3d' };
  if (card.kind === 'ore') {
    const mineral = mineralById[card.mineral];
    return {
      name: mineral ? mineral.name : card.mineral,
      value: amountText(card.value),
      color: mineral ? mineral.hex : '#d7e4f5',
    };
  }
  if (card.kind === 'astrium') return { name: 'Astrium', value: amountText(card.value), color: '#e4c48a' };
  if (card.kind === 'amenity') return { name: 'Amenity', value: amountText(card.value), color: '#7dffd4' };
  if (card.kind === 'cpu') return { name: 'CPU', value: amountText(card.value), color: '#7eb6ff' };
  return { name: card.kind, value: '', color: '#d7e4f5' };
}

function digInkOn(hex) {
  const n = parseInt(String(hex).slice(1), 16);
  if (!Number.isFinite(n)) return '#f4f1e8';
  const y = (((n >> 16) & 255) * 299 + ((n >> 8) & 255) * 587 + (n & 255) * 114) / 1000;
  return y > 150 ? '#10161f' : '#f4f1e8';
}

function digCardInner(card) {
  const view = digCardView(card);
  return `<b>${esc(view.value)}</b><span>${esc(view.name)}</span>`;
}

function digCardHtml(card) {
  const view = digCardView(card);
  return `<div class="dig-card" style="--ink:${view.color}">${digCardInner(card)}</div>`;
}

function commitReport(report) {
  if (!report || report.filed || !state) return;
  const rock = state.asteroids.get(report.rockKey);
  report.filed = true;
  if (!rock) return;
  if (!rock.drawn) rock.drawn = [];
  for (const card of report.shown) {
    if (card.kind === 'hazard' || card.kind === 'ore') continue;
    rock.drawn.push(card);
  }
  scrollDrawn = true;
  markDirty();
}

function fileDigReports() {
  if (!digAnim) return;
  for (const report of digAnim.reports) commitReport(report);
}

function closeDigPop(keep) {
  fileDigReports();
  const keepIds = keep || new Set();
  if (digAnim && state) {
    for (const report of digAnim.reports) {
      if (keepIds.has(report.uid)) continue;
      const ch = state.crew.get(report.uid);
      if (ch && ch.hp <= 0) discardCrew(ch);
    }
  }
  for (const fly of digAnim?.oreFlights || []) fly.el.remove();
  for (const fly of digAnim?.hazardFlights || []) fly.el.remove();
  digAnim = null;
  oreInFlight = {};
  if (state) state.digReport = null;
  const sort = document.getElementById('rockDeckSort');
  if (sort) sort.innerHTML = '';
  const mover = document.getElementById('rockDeckMover');
  if (mover) mover.hidden = true;
  const collect = document.getElementById('rockDeckCollect');
  if (collect) collect.hidden = true;
  const oreFly = document.getElementById('oreFly');
  if (oreFly) oreFly.hidden = true;
  markDirty();
}

function releaseOre(card) {
  if (!card || card.kind !== 'ore') return;
  const left = Math.round(((oreInFlight[card.mineral] || 0) - card.value) * 10) / 10;
  if (left <= 0.001) delete oreInFlight[card.mineral];
  else oreInFlight[card.mineral] = left;
  markDirty();
}

function armDigReport(now) {
  const report = digAnim.reports[digAnim.index];
  digAnim.uid = report.uid;
  digAnim.card = 0;
  digAnim.deckShown = report.deckLeft + report.shown.length;
  digAnim.playerShown = report.quota;
  digAnim.hpShown = report.hpBefore;
  digAnim.grid = [];
  digAnim.mover = null;
  digAnim.sortFlyers = null;
  digAnim.hazardShake = false;
  digAnim.heartShake = false;
  digAnim.hpCut = false;
  digAnim.badgeLeft = null;
  digAnim.oreFlights = [];
  digAnim.hazardFlights = [];
  digAnim.sortFrom = null;
  const crewC = hexCenter(report.col, report.row);
  const rockC = hexCenter(report.rockCol, report.rockRow);
  digAnim.fromWorld = { x: (crewC.x + rockC.x) / 2, y: (crewC.y + rockC.y) / 2 };
  digAnim.t0 = now;
  focusDigRock(report.rockKey);
  if (reduceMotion) {
    digAnim.grid = report.shown.slice();
    digAnim.deckShown = report.deckLeft;
    const kept = report.shown.filter((card) => card.kind !== 'hazard').length;
    digAnim.playerShown = Math.max(0, report.quota - kept);
    digAnim.hpShown = report.hpBefore;
    if (digAnim.playerShown <= 0) digAnim.badgeLeft = now;
    digAnim.phase = digAnim.grid.length ? 'collect' : 'gap';
    return;
  }
  digAnim.phase = 'fly';
}

function advanceDigReport(now) {
  digAnim.index += 1;
  if (digAnim.index >= digAnim.reports.length) {
    closeDigPop();
    return;
  }
  armDigReport(now);
}

function beginDigDraw(now) {
  const report = digAnim.reports[digAnim.index];
  const card = report.shown[digAnim.card];
  if (!card) {
    settleDraw(now);
    return;
  }
  digAnim.deckShown = Math.max(0, digAnim.deckShown - 1);
  if (card.kind !== 'hazard') digAnim.playerShown = Math.max(0, digAnim.playerShown - 1);
  if (digAnim.playerShown <= 0 && digAnim.badgeLeft == null) digAnim.badgeLeft = now;
  spawnPebbles(6);
  digAnim.mover = card;
  digAnim.phase = 'draw';
  digAnim.t0 = now;
}

function settleDraw(now) {
  digAnim.mover = null;
  if (!digAnim.grid.length) {
    commitReport(digAnim.reports[digAnim.index]);
    advanceDigReport(now);
    return;
  }
  digAnim.phase = 'collect';
  digAnim.t0 = now;
}

function nextDigCard(now) {
  digAnim.card += 1;
  digAnim.mover = null;
  digAnim.hazardShake = false;
  digAnim.heartShake = false;
  digAnim.hpCut = false;
  const report = digAnim.reports[digAnim.index];
  if (digAnim.card >= report.shown.length) settleDraw(now);
  else beginDigDraw(now);
}

function landDigCard(now) {
  digAnim.grid.push(digAnim.mover);
  nextDigCard(now);
}

function deckApproachPoint() {
  const card = document.getElementById('rockDeckCard');
  const viewRect = viewEl.getBoundingClientRect();
  if (!card) return { x: viewRect.width * 0.7, y: 72 };
  const rect = card.getBoundingClientRect();
  const half = 22 * drillBadgeMul();
  return {
    x: rect.left - viewRect.left - half - 8,
    y: rect.top - viewRect.top + rect.height * 0.62,
  };
}

function digBadgePose() {
  if (!digAnim?.fromWorld) return null;
  const now = performance.now();
  const left = digAnim.badgeLeft == null ? 0 : now - digAnim.badgeLeft;
  if (digAnim.badgeLeft != null && left >= DIG_BADGE_HOLD + DIG_BADGE_EXIT) return null;
  const from = worldToScreen(digAnim.fromWorld.x, digAnim.fromWorld.y);
  const to = deckApproachPoint();
  const flying = digAnim.phase === 'fly' && !reduceMotion;
  const t = flying ? Math.min(1, (now - digAnim.t0) / DIG_FLY) : 1;
  const move = flying ? easeOut(t) : 1;
  let scale = 1 + move;
  if (left > DIG_BADGE_HOLD) scale *= 1 - (left - DIG_BADGE_HOLD) / DIG_BADGE_EXIT;
  return {
    x: from.x + (to.x - from.x) * move,
    y: from.y + (to.y - from.y) * move,
    scale,
    turn: flying ? t : 1,
    shake: digAnim.phase === 'shake' && digAnim.badgeLeft == null,
  };
}

function panelPoint(el) {
  const base = (document.getElementById('rockDeckSort') || document.getElementById('rockDeck')).getBoundingClientRect();
  const rect = el.getBoundingClientRect();
  return {
    x: rect.left - base.left + rect.width / 2,
    y: rect.top - base.top + rect.height / 2,
  };
}

function pileEl(key) {
  const host = document.getElementById('rockDeckPiles');
  if (!host) return null;
  for (const el of host.children) {
    if (el.dataset.pile === key) return el;
  }
  return null;
}

function finishCollect(now) {
  if (digAnim.oreFlights?.length) {
    digAnim.phase = 'ore';
    return;
  }
  if (digAnim.hazardFlights?.length) {
    digAnim.phase = 'hazard';
    return;
  }
  advanceDigReport(now);
}

function crewSpot() {
  const report = digAnim.reports[digAnim.index];
  const viewRect = viewEl.getBoundingClientRect();
  const actor = crewActors.get(report.uid);
  if (actor && !actor.el.hidden) {
    return {
      x: viewRect.left + actor.x + AXIS_X * actor.scale,
      y: viewRect.top + actor.y + AXIS_Y * actor.scale,
    };
  }
  const center = hexCenter(report.col, report.row);
  const screen = worldToScreen(center.x, center.y);
  return { x: viewRect.left + screen.x, y: viewRect.top + screen.y };
}

function flinchCrew(now) {
  const actor = crewActors.get(digAnim.reports[digAnim.index].uid);
  if (!actor || reduceMotion) return;
  actor.angle = -0.12;
  actor.angleVel = 14;
  actor.blinkUntil = now + 180;
}

function launchHazardFlights(cards, now) {
  const to = crewSpot();
  const gap = DIG_HAZARD + DIG_HIT_LAG + 220;
  digAnim.hazardFlights = cards.map((item, index) => {
    const el = document.createElement('div');
    el.className = 'dig-card hit-fly';
    const face = digCardView(item.card);
    el.style.setProperty('--ink', face.color);
    el.innerHTML = digCardInner(item.card);
    el.style.transform = `translate(${item.from.x}px, ${item.from.y}px) translate(-50%, -50%)`;
    document.body.append(el);
    return {
      el,
      x0: item.from.x,
      y0: item.from.y,
      x1: to.x,
      y1: to.y,
      born: now,
      delay: index * gap,
      hit: false,
      cut: false,
    };
  });
}

function stepHazardFlights(now) {
  if (!digAnim?.hazardFlights?.length) {
    if (digAnim) digAnim.heartShake = false;
    return;
  }
  const pending = [];
  let shaking = false;
  for (const fly of digAnim.hazardFlights) {
    const age = now - fly.born - fly.delay;
    if (!fly.hit) {
      const travel = Math.max(0, Math.min(1, age / DIG_HAZARD));
      const t = easeOut(travel);
      const x = fly.x0 + (fly.x1 - fly.x0) * t;
      const y = fly.y0 + (fly.y1 - fly.y0) * t;
      const scale = 1 - travel ** 1.7 * 0.9;
      fly.el.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%) scale(${scale})`;
      if (age >= DIG_HAZARD) {
        fly.hit = true;
        fly.el.remove();
        flinchCrew(now);
      }
    } else if (!fly.cut && age >= DIG_HAZARD + DIG_HIT_LAG) {
      fly.cut = true;
      digAnim.hpShown = Math.max(0, digAnim.hpShown - 1);
    }
    if (fly.hit && !fly.cut) shaking = true;
    if (fly.cut && age >= DIG_HAZARD + DIG_HIT_LAG + 160) continue;
    pending.push(fly);
  }
  digAnim.hazardFlights = pending;
  digAnim.heartShake = shaking;
}

function launchOreFlights(cards, now) {
  digAnim.oreFlights = cards.map((item, index) => {
    const el = document.createElement('div');
    el.className = 'dig-card ore-fly';
    const face = digCardView(item.card);
    el.style.setProperty('--ink', face.color);
    el.innerHTML = digCardInner(item.card);
    document.body.append(el);
    const to = oreSpot(item.card.mineral);
    return {
      el,
      card: item.card,
      x0: item.from.x,
      y0: item.from.y,
      x1: to.x,
      y1: to.y,
      born: now,
      delay: index * DIG_STAGGER,
    };
  });
}

function stepOreFlights(now) {
  if (!digAnim?.oreFlights?.length) return;
  const pending = [];
  for (const fly of digAnim.oreFlights) {
    const age = now - fly.born - fly.delay;
    const t = easeOut(Math.max(0, Math.min(1, age / DIG_ORE)));
    const x = fly.x0 + (fly.x1 - fly.x0) * t;
    const y = fly.y0 + (fly.y1 - fly.y0) * t;
    fly.el.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%)`;
    if (age >= DIG_ORE) {
      releaseOre(fly.card);
      fly.el.remove();
    } else pending.push(fly);
  }
  digAnim.oreFlights = pending;
}

function beginSort(now) {
  const report = digAnim.reports[digAnim.index];
  if (!digAnim.grid.length || reduceMotion) {
    commitReport(report);
    digAnim.grid = [];
    digAnim.sortFrom = null;
    finishCollect(now);
    return;
  }
  const host = document.getElementById('rockDeckSort');
  const draw = document.getElementById('rockDeckDraw');
  const piles = document.getElementById('rockDeckPiles');
  paintDeckPiles(state.asteroids.get(report.rockKey));
  host.innerHTML = '';
  const reserved = new Map();
  for (const card of digAnim.grid) {
    const key = digPileKey(card);
    if (pileEl(key) || reserved.has(key)) continue;
    const slot = document.createElement('div');
    slot.className = 'dig-pile';
    slot.dataset.pile = key;
    slot.style.visibility = 'hidden';
    slot.innerHTML = digCardHtml(card);
    piles.append(slot);
    reserved.set(key, slot);
  }
  digAnim.sortFlyers = digAnim.grid.map((card, i) => {
    const key = digPileKey(card);
    const pile = pileEl(key);
    const to = panelPoint(pile);
    const cell = draw.children[i];
    const from = digAnim.sortFrom?.[i] || (cell ? panelPoint(cell) : panelPoint(document.getElementById('rockDeckCard')));
    const el = document.createElement('div');
    el.className = 'dig-card rock-deck__mover';
    el.hidden = false;
    const face = digCardView(card);
    el.style.setProperty('--ink', face.color);
    el.innerHTML = digCardInner(card);
    host.append(el);
    return { el, x0: from.x, y0: from.y, x1: to.x, y1: to.y, delay: i * DIG_STAGGER };
  });
  digAnim.sortFrom = null;
  digAnim.phase = 'sort';
  digAnim.t0 = now;
}

function stepDigPop(now) {
  if (digAnim.phase === 'zoom') {
    if (focusAnim) return;
    armDigReport(now);
    return;
  }
  stepOreFlights(now);
  stepHazardFlights(now);
  const age = now - digAnim.t0;
  if (digAnim.phase === 'fly' && age >= DIG_FLY) {
    digAnim.phase = 'shake';
    digAnim.t0 = now;
    spawnPebbles(5);
  } else if (digAnim.phase === 'shake' && age >= DIG_SHAKE) {
    if (!digAnim.reports[digAnim.index].shown.length) {
      commitReport(digAnim.reports[digAnim.index]);
      advanceDigReport(now);
    } else beginDigDraw(now);
  }   else if (digAnim.phase === 'draw' && age >= DIG_DRAW) landDigCard(now);
  else if (digAnim.phase === 'gap') advanceDigReport(now);
  else if (digAnim.phase === 'ore') {
    if (!digAnim.oreFlights.length) finishCollect(now);
  } else if (digAnim.phase === 'hazard') {
    if (!digAnim.hazardFlights.length) advanceDigReport(now);
  } else if (digAnim.phase === 'sort') {
    const last = digAnim.sortFlyers[digAnim.sortFlyers.length - 1];
    if (age >= last.delay + DIG_SORT) {
      commitReport(digAnim.reports[digAnim.index]);
      digAnim.grid = [];
      digAnim.sortFlyers = null;
      const host = document.getElementById('rockDeckSort');
      if (host) host.innerHTML = '';
      finishCollect(now);
    }
  }
}

function paintSort(now) {
  const age = now - digAnim.t0;
  for (const flyer of digAnim.sortFlyers || []) {
    const t = easeOut(Math.max(0, Math.min(1, (age - flyer.delay) / DIG_SORT)));
    const x = flyer.x0 + (flyer.x1 - flyer.x0) * t;
    const y = flyer.y0 + (flyer.y1 - flyer.y0) * t;
    flyer.el.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%)`;
  }
}

function screenCenter(el) {
  const rect = el.getBoundingClientRect();
  return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
}

function oreSpot(mineral) {
  const el = document.querySelector(`#stores [data-ore="${mineral}"]`);
  if (el) return screenCenter(el);
  return { x: window.innerWidth - 96, y: window.innerHeight - 96 };
}

function collectDig() {
  if (!digAnim || digAnim.phase !== 'collect') return;
  const now = performance.now();
  const draw = document.getElementById('rockDeckDraw');
  const deckCard = document.getElementById('rockDeckCard');
  const ore = [];
  const hazards = [];
  const kept = [];
  const froms = [];
  digAnim.grid.forEach((card, i) => {
    const cell = draw?.children[i];
    const from = cell ? screenCenter(cell) : screenCenter(deckCard);
    if (card.kind === 'ore') ore.push({ card, from });
    else if (card.kind === 'hazard') hazards.push({ card, from });
    else {
      kept.push(card);
      froms.push(cell ? panelPoint(cell) : panelPoint(deckCard));
    }
  });
  if (reduceMotion) {
    for (const item of ore) releaseOre(item.card);
    digAnim.oreFlights = [];
    digAnim.hazardFlights = [];
    digAnim.hpShown = digAnim.reports[digAnim.index].hp;
    digAnim.heartShake = false;
  } else {
    launchOreFlights(ore, now);
    launchHazardFlights(hazards, now);
  }
  digAnim.grid = kept;
  digAnim.sortFrom = froms;
  beginSort(now);
}

function paintMover(now) {
  const mover = document.getElementById('rockDeckMover');
  if (!mover) return;
  if (!digAnim || digAnim.phase !== 'draw' || !digAnim.mover) {
    mover.hidden = true;
    return;
  }
  mover.hidden = false;
  const stamp = `${digAnim.index}:${digAnim.card}`;
  if (mover.dataset.stamp !== stamp) {
    mover.dataset.stamp = stamp;
    const face = digCardView(digAnim.mover);
    mover.style.setProperty('--ink', face.color);
    mover.innerHTML = digCardInner(digAnim.mover);
  }
  const from = panelPoint(document.getElementById('rockDeckCard'));
  const draw = document.getElementById('rockDeckDraw');
  const cell = draw.children[digAnim.grid.length] || draw.children[draw.children.length - 1];
  const to = cell ? panelPoint(cell) : from;
  const t = easeOut(Math.min(1, (now - digAnim.t0) / DIG_DRAW));
  const x = from.x + (to.x - from.x) * t;
  const y = from.y + (to.y - from.y) * t;
  mover.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%)`;
}

function paintDeckGrid() {
  const host = document.getElementById('rockDeckDraw');
  if (!host) return;
  const cards = digAnim?.grid || [];
  const count = Math.max(12, cards.length);
  while (host.children.length < count) {
    const cell = document.createElement('div');
    cell.className = 'rock-deck__cell';
    host.append(cell);
  }
  const hiding = digAnim?.phase === 'sort';
  for (let i = 0; i < host.children.length; i += 1) {
    const cell = host.children[i];
    const card = hiding ? null : cards[i];
    const shake = !!(card && card.kind === 'hazard' && digAnim.hazardShake && i === cards.length - 1);
    const sig = card ? `${i}:${card.kind}:${card.mineral || ''}:${card.value}:${shake ? 1 : 0}` : '';
    cell.classList.toggle('is-shaking', shake);
    if (cell.dataset.sig === sig) continue;
    cell.dataset.sig = sig;
    cell.innerHTML = card ? digCardHtml(card) : '';
  }
}

function drillMarkHtml() {
  return `<svg class="extract-drill" viewBox="0 0 ${DRILL_BADGE_W} ${DRILL_BADGE_H}" aria-hidden="true"><path d="${DRILL_BADGE_PATH}"></path></svg>`;
}

function rewardRows(rock) {
  const costs = { astrium: 1, amenity: 2, cpu: 2 };
  const groups = new Map();
  for (const card of rock.drawn || []) {
    if (!costs[card.kind]) continue;
    if (!groups.has(card.kind)) groups.set(card.kind, []);
    groups.get(card.kind).push(card);
  }
  return ['astrium', 'amenity', 'cpu'].filter((kind) => groups.has(kind)).map((kind) => {
    const cards = groups.get(kind);
    const value = cards.reduce((sum, card) => sum + (card.value || 0), 0);
    return {
      id: kind,
      cards,
      cost: costs[kind],
      qualified: kind === 'astrium' ? value > 0 : value >= 3,
    };
  });
}

function paintDeckPiles(rock) {
  const host = document.getElementById('rockDeckPiles');
  if (!host || !rock) return;
  const groups = new Map();
  for (const card of rock.drawn || []) {
    const key = digPileKey(card);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(card);
  }
  const sig = `piles:${[...groups.entries()].map(([key, cards]) => `${key}:${cards.length}`).join('|')}`;
  if (host.dataset.sig === sig) return;
  host.dataset.sig = sig;
  host.innerHTML = [...groups.entries()].map(([key, cards]) => {
    const count = cards.length > 1 ? `<em>${cards.length}</em>` : '';
    return `<div class="dig-pile" data-pile="${esc(key)}">${digCardHtml(cards[cards.length - 1])}${count}</div>`;
  }).join('');
}

function paintExtractRows(rock) {
  const host = document.getElementById('rockDeckPiles');
  const extract = state.extract;
  if (!host || !extract) return;
  const left = extract.drills - extract.spent;
  const rows = rewardRows(rock);
  const sig = `extract:${left}:${extract.confirm ? 1 : 0}:${rows.map((row) => `${row.id}:${row.cards.length}:${extract.bought[row.id] ? 1 : 0}`).join('|')}`;
  if (host.dataset.sig === sig) return;
  host.dataset.sig = sig;
  const body = rows.map((row) => {
    const bought = !!extract.bought[row.id];
    const disabled = bought || !row.qualified || left < row.cost;
    const cards = row.cards.map((card) => digCardHtml(card)).join('');
    return `<button type="button" class="extract-row${bought ? ' is-bought' : ''}" data-buy="${row.id}" ${disabled ? 'disabled' : ''}><span class="extract-row__cost">${row.cost}${drillMarkHtml()}</span><span class="extract-row__cards">${cards}</span></button>`;
  }).join('');
  const warn = extract.confirm
    ? '<p class="extract-warn">Closing leaves the remaining Drills behind.</p><button type="button" class="rock-deck__extract" data-confirm-close>Close anyway</button>'
    : '<button type="button" class="rock-deck__extract" data-close-extract>Close</button>';
  host.innerHTML = `<p class="extract-left">Remaining Drills: ${left}</p>${body || '<p class="muted">Nothing to extract.</p>'}${warn}`;
}

function paintDeck(now) {
  const deck = document.getElementById('rockDeck');
  if (!deck) return;
  const rock = state?.openKey ? state.asteroids.get(state.openKey) : null;
  const show = !!(rock && state.mode !== 'astrium');
  deck.hidden = !show;
  if (!show) return;
  const live = digAnim && digAnim.reports[digAnim.index]?.rockKey === rock.key;
  const count = live ? digAnim.deckShown : rock.deck.length;
  const countEl = document.getElementById('rockDeckCount');
  if (countEl) countEl.textContent = String(count);
  document.getElementById('rockDeckCard')?.classList.toggle('is-shaking', !!(live && digAnim.phase === 'shake'));
  paintDeckGrid();
  const label = document.getElementById('rockDeckLabel');
  const extractBtn = document.getElementById('rockDeckExtract');
  const choosing = state.extract?.key === rock.key;
  deck.classList.toggle('is-extract', choosing);
  if (choosing) {
    if (label) label.textContent = 'Choose Rewards to Extract';
    if (extractBtn) extractBtn.hidden = true;
    paintExtractRows(rock);
  } else {
    if (label) label.textContent = 'Crystallized Rewards';
    paintDeckPiles(rock);
    const digging = !!(digAnim && digAnim.reports.some((report) => report.rockKey === rock.key));
    if (extractBtn) {
      extractBtn.hidden = digging || !livingOn(rock).length || rock.closed;
      extractBtn.dataset.extract = rock.key;
    }
  }
  const stamp = now || performance.now();
  paintMover(stamp);
  const collect = document.getElementById('rockDeckCollect');
  if (collect) collect.hidden = !(live && digAnim.phase === 'collect' && digAnim.grid.length);
  if (live && digAnim.phase === 'sort') paintSort(stamp);
  if (scrollDrawn) {
    scrollDrawn = false;
    deck.scrollTop = deck.scrollHeight;
  }
}

function spawnPebbles(count) {
  pebbleFx.spawn(count);
}

function paintPebbles(now) {
  pebbleFx.paint(now);
}

function tickDigPop(now) {
  if (!state || gameScreen.hidden) {
    const deck = document.getElementById('rockDeck');
    if (deck) deck.hidden = true;
    pebbleFx.clear();
    return;
  }
  if (digAnim) stepDigPop(now);
  paintDeck(now);
  paintPebbles(now);
}

function renderPopup() {
  dialogEl.hidden = true;
  dialogEl.innerHTML = '';
}

const NEBULA_SEED = 23;
const nebulaCache = new Map();
let nebulaBaker = null;

function nebulaBackground(accent) {
  if (nebulaCache.has(accent)) return nebulaCache.get(accent);
  try {
    if (!nebulaBaker) {
      const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
      renderer.setPixelRatio(1);
      const scene = new THREE.Scene();
      const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 2);
      camera.position.z = 1;
      const mat = new THREE.ShaderMaterial({
        uniforms: {
          seed: { value: NEBULA_SEED },
          aspect: { value: 1 },
          tint: { value: new THREE.Color(accent) },
        },
        vertexShader: 'varying vec2 uvv;void main(){uvv=uv;gl_Position=vec4(position.xy,0.,1.);}',
        fragmentShader: `precision highp float;varying vec2 uvv;uniform float seed,aspect;uniform vec3 tint;
float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7))+seed*17.3)*43758.5453);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}
float fb(vec2 p){float s=0.,a=.5;for(int i=0;i<6;i++){s+=a*n(p);p=mat2(1.6,-1.2,1.2,1.6)*p;a*=.5;}return s;}
void main(){vec2 p=(uvv-.5)*vec2(aspect,1.)*4.;float q=fb(p+vec2(3.2,7.1));float r=fb(p+4.*q);float cloud=pow(smoothstep(.25,.8,r),1.7);vec3 c=vec3(.012,.017,.045)+cloud*(tint*.85+vec3(.12,.08,.24));c+=pow(cloud,3.)*.5;vec2 st=uvv*vec2(150.*aspect,150.);float h=hash(floor(st));float star=step(.988,h)*smoothstep(.17,0.,length(fract(st)-.5));c+=star*vec3(.8,.9,1.);gl_FragColor=vec4(c,1.);}`,
      });
      scene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat));
      nebulaBaker = { renderer, scene, camera, mat };
    }
    const { renderer, scene, camera, mat } = nebulaBaker;
    const w = 426;
    const h = 232;
    renderer.setSize(w, h, false);
    mat.uniforms.seed.value = NEBULA_SEED;
    mat.uniforms.aspect.value = w / h;
    mat.uniforms.tint.value.set(accent);
    renderer.render(scene, camera);
    const url = renderer.domElement.toDataURL('image/jpeg', 0.86);
    nebulaCache.set(accent, url);
    return url;
  } catch (_) {
    nebulaCache.set(accent, '');
    return '';
  }
}

function crewMark(color) {
  const frame = 'viewBox="-20 -22 40 46" aria-hidden="true"';
  if (color === 'red') {
    return `<svg ${frame}><path fill="currentColor" d="M0-15C12-5 16 4 10 11C2 20-15 12-12 1Q-8-5-5-8Q-5 0 0-15Z"/></svg>`;
  }
  if (color === 'blue') {
    return `<svg ${frame}><path fill="currentColor" d="M0-15C4-7 13 1 12 7C10 20-12 18-12 7C-13 1-4-7 0-15Z"/></svg>`;
  }
  if (color === 'green') {
    return `<svg ${frame}><path fill="currentColor" d="M-12 12Q-20-13 14-14Q15 15-12 12Z"/><path d="M-12 12L8-8" fill="none" stroke="#163b28" stroke-width="2.5" stroke-linecap="round"/></svg>`;
  }
  if (color === 'white') {
    return `<svg ${frame}><path fill="currentColor" fill-rule="evenodd" d="M14 0A14 14 0 1 0-14 0A14 14 0 1 0 14 0M18-5A12 12 0 1 1-6-5A12 12 0 1 1 18-5Z"/></svg>`;
  }
  return `<svg ${frame}><ellipse cx="0" cy="0" rx="15" ry="8" fill="none" stroke="currentColor" stroke-width="2.5" transform="rotate(-25.8)"/><circle cx="0" cy="0" r="7" fill="currentColor"/></svg>`;
}

function toughnessShield(hp) {
  return `<svg class="dossier__hp" viewBox="-2 -8 104 112" role="img" aria-label="Toughness ${hp}">
    <path d="M8 6Q50-3.5 92 6Q98 10 96 25C96 62 78 82 50 99C22 82 4 62 4 25Q2 10 8 6Z"/>
    <text x="50" y="43" text-anchor="middle" dominant-baseline="central">${hp}</text>
  </svg>`;
}

function abilityName(ability) {
  const tagged = /^(?:Activate|Deploy) - (.+)$/.exec(ability);
  if (tagged) return tagged[1];
  const aura = /^([^:]+):/.exec(ability);
  if (aura) return aura[1];
  const self = /^This unit has \((.+)\)\.$/.exec(ability);
  if (self) return self[1];
  return ability;
}

function slotMarks(def) {
  if (def.pattern === 'counter') return [`${def.threshold}+`];
  if (def.pattern === 'exact') return def.faces.map(String);
  if (SLOT_LABELS[def.pattern]) return SLOT_LABELS[def.pattern].slice(0, def.slots);
  return Array(def.slots).fill('X');
}

function dossierHtml(card, retire, { embedTypeIcons = false } = {}) {
  const def = DEFS[card.defId];
  const cost = energyCost(def);
  const broke = !DEBUG && cost > state.energy;
  const ink = CARD_INK[card.color] || CARD_INK.blue;
  const nebula = nebulaBackground(ink.accent);
  const faces = slotMarks(def).map((mark) => (
    /^[1-6]$/.test(mark)
      ? `<span class="dossier__die">${dieFaceHtml(Number(mark))}</span>`
      : `<span class="dossier__pip">${esc(mark)}</span>`
  )).join('');
  const retireBtn = retire
    ? `<button type="button" class="dossier__retire" data-retire="${card.uid}">Retire · ✦ ${amountText(def.cost)}</button>`
    : '';
  const types = def.types || [];
  const typeInner = embedTypeIcons ? typeIconsHtml(types) : typeSlotsHtml(types);
  const typeCount = types.length;
  return `<article class="dossier ${broke ? 'is-broke' : 'is-playable'}" data-card="${card.uid}" style="--accent:${ink.accent};--light:${ink.light};--dark:${ink.dark}">
      <header class="dossier__namebar">
        <h3 class="dossier__name">${esc(def.name)}</h3>
        <span class="dossier__suit" style="color:${ink.light}" aria-hidden="true">${crewMark(card.color)}</span>
      </header>
      <div class="dossier__frame" style="${nebula ? `background-image:url('${nebula}')` : ''}">
        <img src="${BODY_SRC[card.color]}" alt="" draggable="false">
        <img src="img/h0.png" alt="" draggable="false">
      </div>
      ${typeInner ? `<div class="dossier__banner" data-count="${typeCount}" aria-label="${esc(types.join(', '))}">${typeInner}</div>` : ''}
      <div class="dossier__cost" title="Requires ${cost} energy">${cost}</div>
      <div class="dossier__drag"></div>
      <p class="dossier__ability">${esc(def.ability)}</p>
      <footer class="dossier__foot">
        <div class="dossier__active">${faces}<span class="dossier__gt">›</span><span class="dossier__power">${def.base}</span></div>
      </footer>
      ${toughnessShield(def.hp)}
      ${retireBtn}
    </article>`;
}

function ammoHtml(weapon) {
  const w = weaponOf(weapon);
  const casing = !w.oreType && w.id !== 'basic';
  const icon = missileIcon(w.model ?? 0, { casing });
  const src = icon?.src || '';
  const cells = Array.from({ length: w.maxAmmo || AMMO_DEFAULT }, (_, index) => {
    const spent = index >= w.ammo;
    return `<span class="ammo-pip${spent ? ' is-spent' : ''}" style="--accent:${highlightColor(w)}">${src ? `<img src="${src}" alt="">` : ''}</span>`;
  }).join('');
  return `<span class="ammo-row" title="Ammo ${w.ammo}/${w.maxAmmo}">${cells}</span>`;
}

function renderWeaponBay() {
  const root = document.getElementById('weaponRing');
  const level = document.getElementById('weaponLevel');
  if (!root || !state?.weapons) return;
  ensureShipIcons();
  const weapons = state.weapons;
  const layout = ringLayout();
  const activatedValues = state.attack?.phase === 'choose'
    ? state.attack.rolls.filter((roll) => state.attack.picked.includes(roll.wedge)).map((roll) => roll.value)
    : [];
  const pair = activatedValues.length >= 2 && attackHasPair(activatedValues);
  const dragDie = drag && drag.kind === 'die' ? state.dice.get(drag.dieId) : null;
  if (level) {
    level.textContent = String(weapons.level).padStart(2, '0');
    level.parentElement.classList.toggle('is-glow', performance.now() < weapons.glowUntil);
  }
  const lines = layout.wedges.map((wedge) => (
    `<line x1="${wedge.line.x1}" y1="${wedge.line.y1}" x2="${wedge.line.x2}" y2="${wedge.line.y2}"></line>`
  )).join('');
  const fills = layout.wedges.map((wedge, index) => {
    const lit = !!weapons.slots[index];
    const weapon = weaponOf(weapons.installed[index]);
    const paired = pair && weapon.ability?.type === 'pair';
    const hot = !lit && dragDie && !dragDie.locked && dragDie.value === wedge.face;
    return `<polygon points="${wedge.points}" data-weapon-wedge="${index}" data-face="${wedge.face}" class="${lit ? 'is-lit' : ''}${paired ? ' is-pair' : ''}${hot ? ' is-hot' : ''}"></polygon>`;
  }).join('');
  const slots = layout.wedges.map((wedge, index) => {
    const id = weapons.slots[index];
    const die = id && state.dice.get(id);
    const hot = !die && dragDie && dragDie.value === wedge.face && !dragDie.locked;
    return `<button type="button" class="weapon-slot${die ? ' is-filled' : ''}${hot ? ' is-hot' : ''}" data-weapon-slot="${index}" data-face="${wedge.face}" style="left:${wedge.slot.x}%;top:${wedge.slot.y}%" aria-label="Weapon slot ${wedge.face}">${die ? dieFaceHtml(die.value) : wedge.face}</button>`;
  }).join('');
  const labels = layout.wedges.map((wedge, index) => {
    const weapon = weaponOf(weapons.installed[index]);
    const damage = weaponBaseDamage(weapon, weapons.level);
    const spent = !weaponHasAmmo(weapon) ? ' is-used' : '';
    return `<div class="weapon-label${spent}" style="left:${wedge.label.x}%;top:${wedge.label.y}%"><b>✸ ${damage}</b>${ammoHtml(weapon)}<span>${esc(weapon.name)}</span></div>`;
  }).join('');
  root.innerHTML = `
    <svg class="weapon-ring__svg" viewBox="0 0 100 100" aria-hidden="true">${fills}${lines}</svg>
    ${slots}
    ${labels}
  `;
}

function renderCraft() {
  const pop = document.getElementById('craftPop');
  if (!pop) return;
  document.getElementById('btnCraft')?.classList.toggle('is-open', !!state?.craftOpen);
  if (!state?.craftOpen) {
    pop.hidden = true;
    pop.innerHTML = '';
    return;
  }
  ensureShipIcons();
  placeOverMap(pop);
  pop.hidden = false;
  const recipes = casingDefs().map((base) => scaledCasing(base.id, 1));
  const rows = recipes.map((casing) => {
    const afford = canAfford(state, casing.cost);
    const selected = state.craftPick === casing.id;
    const icon = missileIcon(casing.model ?? 0, { casing: true });
    return `<article class="craft-recipe${afford ? '' : ' is-poor'}${selected ? ' is-pick' : ''}">
      <div class="craft-recipe__art">${icon ? `<img src="${icon.src}" alt="">` : ''}</div>
      <div>
        <h3>${esc(casing.name)} casing</h3>
        <p class="craft-recipe__cost">${esc(costText(casing.cost))} · ${esc(casing.rarity)}</p>
        <p class="craft-recipe__text">✸ ${casing.damage} · ${esc(casing.text)}</p>
      </div>
      <button type="button" data-craft="${casing.id}" ${afford ? '' : 'disabled'}>${selected ? 'Selected' : 'Craft'}</button>
    </article>`;
  }).join('');
  const craftLevel = state.craftBankUid
    ? (state.weapons.bank.find((item) => item.uid === state.craftBankUid)?.level || 1)
    : 1;
  const orePick = state.craftPick
    ? `<div class="craft-replace"><p>Pay with which ore?</p>${activeMinerals().map((mineral) => {
      const def = scaledCasing(state.craftPick, craftLevel);
      const ok = canAffordOreAmount(state, def.cost, mineral.id);
      const on = state.craftOre === mineral.id ? ' is-on' : '';
      return `<button type="button" class="${on}" data-craft-ore="${mineral.id}" ${ok ? '' : 'disabled'}>${esc(mineral.name)} ${def.cost}</button>`;
    }).join('')}</div>
    <div class="craft-replace"><p>Install on which slot?</p>${state.weapons.installed.map((item, index) => (
      `<button type="button" data-replace="${index}" ${state.craftOre ? '' : 'disabled'}>${index + 1} · ${esc(weaponOf(item).name)}</button>`
    )).join('')}</div>`
    : '';
  const bank = Array.from({ length: BANK_MAX }, (_, index) => {
    const item = state.weapons.bank[index];
    if (!item) return '<div class="craft-bank__slot"></div>';
    if (item.kind === 'casing') {
      const def = scaledCasing(item.id, item.level || 1);
      return `<div class="craft-bank__slot is-filled"><span>${esc(def.name)} casing ${def.level}</span><button type="button" data-bank-craft="${item.uid}">Craft</button><button type="button" data-salvage="${item.uid}">Salvage</button></div>`;
    }
    const label = weaponOf(item.weapon || item).name;
    return `<div class="craft-bank__slot is-filled"><span>${esc(label)}</span><button type="button" data-salvage="${item.uid}">Salvage</button></div>`;
  }).join('');
  pop.innerHTML = `
    <div class="craft-pop__head"><h2>Weapon casings</h2><button type="button" data-craft-close>Close</button></div>
    <div class="craft-pop__scroll">
      ${rows}
      ${orePick}
      <h3 class="craft-bank__title">Bay</h3>
      <div class="craft-bank">${bank}</div>
    </div>
  `;
}

function placeOverMap(el) {
  if (!el || !viewEl) return;
  const rect = viewEl.getBoundingClientRect();
  el.style.left = `${rect.left}px`;
  el.style.top = `${rect.top}px`;
  el.style.width = `${rect.width}px`;
  el.style.height = `${rect.height}px`;
}

function placePilePop() {
  placeOverMap(document.getElementById('pilePop'));
  if (state?.craftOpen) placeOverMap(document.getElementById('craftPop'));
}

function renderPilePop() {
  const pop = document.getElementById('pilePop');
  if (!pop) return;
  const open = openPile === 'deck' || openPile === 'discard';
  const boardLock = !!(open || state?.craftOpen);
  gameScreen.classList.toggle('is-pile', boardLock && !!state);
  const lock = document.getElementById('pileLock');
  if (lock) lock.hidden = !boardLock || !state;
  document.getElementById('deckPile')?.classList.toggle('is-open', openPile === 'deck');
  document.getElementById('discardPile')?.classList.toggle('is-open', openPile === 'discard');
  const pile = openPile === 'deck' ? state?.deck : openPile === 'discard' ? state?.discard : null;
  if (!pile) {
    pileSig = '';
    pop.hidden = true;
    pop.innerHTML = '';
    return;
  }
  placePilePop();
  const sig = `${openPile}:${pile.map((card) => card.uid).join(',')}`;
  if (sig === pileSig && !pop.hidden) return;
  const scrollTop = pop.querySelector('.pile-pop__scroll')?.scrollTop || 0;
  pileSig = sig;
  const title = openPile === 'deck' ? 'Deck' : 'Discard';
  const cards = [...pile].reverse();
  pop.hidden = false;
  pop.innerHTML = `
    <div class="pile-pop__head">
      <h2>${title} <span class="muted">${cards.length}</span></h2>
    </div>
    <div class="pile-pop__scroll">
      ${cards.length
        ? cards.map((card) => `<div class="pile-pop__card">${dossierHtml(card, false, { embedTypeIcons: true })}</div>`).join('')
        : '<p class="muted pile-pop__empty">Empty</p>'}
    </div>
  `;
  const scroller = pop.querySelector('.pile-pop__scroll');
  if (scroller) scroller.scrollTop = scrollTop;
}

function togglePile(which) {
  if (state) {
    state.craftOpen = false;
    state.craftPick = null;
  }
  openPile = openPile === which ? null : which;
  if (!openPile) pileSig = '';
  renderPilePop();
  if (state?.craftOpen === false) renderCraft();
}

function toggleCraft() {
  if (!state || state.mode === 'fly') return;
  if (state.attack && (state.attack.phase === 'rolling' || state.attack.phase === 'choose')) {
    pushLog('Finish or skip the attack');
    markDirty();
    return;
  }
  openPile = null;
  pileSig = '';
  state.craftOpen = !state.craftOpen;
  if (!state.craftOpen) {
    state.craftPick = null;
    state.craftOre = null;
  }
  markDirty();
}

function craftReplace(index) {
  const casingId = state.craftPick;
  const oreType = state.craftOre;
  if (!casingId || !oreType || index < 0 || index >= state.weapons.installed.length) return;
  const bankItem = state.craftBankUid
    ? state.weapons.bank.find((item) => item.uid === state.craftBankUid)
    : null;
  const level = bankItem?.level || 1;
  const def = scaledCasing(casingId, level);
  if (!canAffordOreAmount(state, def.cost, oreType)) return;
  if (!bankItem && state.weapons.bank.length >= BANK_MAX) {
    pushLog('The crafted bay is full');
    return;
  }
  payOreAmount(state, def.cost, oreType);
  if (bankItem) {
    state.weapons.bank = state.weapons.bank.filter((item) => item.uid !== bankItem.uid);
  }
  const previous = weaponOf(state.weapons.installed[index]);
  state.weapons.bank.push({
    uid: `m${seq++}`,
    kind: 'weapon',
    id: previous.id,
    weapon: { ...previous },
    cost: previous.cost,
    oreType: previous.oreType,
  });
  const crafted = makeWeapon(casingId, level, oreType, AMMO_DEFAULT);
  crafted.damage = def.damage;
  crafted.ability = def.ability;
  crafted.cost = def.cost;
  crafted.level = def.level;
  crafted.name = `${ORE_NAMES[oreType] || oreType} ${def.name}`;
  state.weapons.installed[index] = crafted;
  pushLog(`${crafted.name} replaces slot ${index + 1}`);
  state.craftPick = null;
  state.craftOre = null;
  state.craftBankUid = null;
  markDirty();
}

function salvageMissile(uid) {
  const index = state.weapons.bank.findIndex((item) => item.uid === uid);
  if (index < 0) return;
  const [item] = state.weapons.bank.splice(index, 1);
  const gained = salvageOre(state, item.cost, item.oreType);
  pushLog(gained.length ? `Salvaged ${gained.join(', ')}` : 'Nothing to salvage');
  markDirty();
}

function renderDom() {
  if (!state) return;
  document.getElementById('roundNum').textContent = String(state.round);
  const shopWait = document.getElementById('shopWait');
  if (shopWait) shopWait.textContent = shopWaitText();
  const energyEl = document.getElementById('energy');
  const energyNum = document.getElementById('energyNum');
  const energyMax = document.getElementById('energyMax');
  if (energyNum) energyNum.textContent = String(state.energy);
  if (energyMax) energyMax.textContent = `/${MAX_ENERGY}`;
  if (energyEl) energyEl.title = `Energy ${state.energy} of ${MAX_ENERGY}`;
  const deckCount = document.getElementById('deckCount');
  const discardCount = document.getElementById('discardCount');
  if (deckCount) deckCount.textContent = String(state.deck.length);
  if (discardCount) discardCount.textContent = String(state.discard.length);
  document.getElementById('deckPile')?.setAttribute('aria-label', `Deck, ${state.deck.length} cards`);
  document.getElementById('discardPile')?.setAttribute('aria-label', `Discard, ${state.discard.length} cards`);
  document.getElementById('stores').innerHTML = `
    <span class="store store--astrium" title="Astrium">✦ ${amountText(state.astrium)}</span>
    <span class="store" title="Ship shield and hull">Shield ${state.ship.shield}/${shieldMax()} · Hull ${state.ship.hp}</span>
    <span class="store" title="Amenity ${state.amenity.points}/${trackNeed(state.amenity.level)}">Amenity ${state.amenity.level}</span>
    <span class="store" title="CPU ${state.cpu.points}/${trackNeed(state.cpu.level)}">CPU ${state.cpu.level}</span>
    <div class="ore-cards">${activeMinerals().slice().sort((a, b) => a.name.localeCompare(b.name)).map((mineral) => (
      `<span class="store" data-ore="${mineral.id}" style="--ink:${mineral.hex}" title="${esc(mineral.name)} ore">${oreIconMarkup(mineral)}<b>${amountText(oreShown(mineral.id))}</b></span>`
    )).join('')}</div>
  `;
  const retiring = state.mode === 'astrium' && state.shop && !state.shop.retired;
  const previousHand = new Map();
  for (const card of handCardEls()) {
    previousHand.set(card.dataset.card, { left: card.style.left, transform: card.style.transform });
  }
  const arrivals = drawArrivals.splice(0);
  handEl.innerHTML = state.hand.map((card) => dossierHtml(card, retiring)).join('') || '<p class="muted">No crew in hand.</p>';
  if (energyEl) handEl.appendChild(energyEl);
  const cargoEl = document.getElementById('cargo');
  if (cargoEl) {
    const bearers = [...state.hand, ...state.discard, ...crewList()];
    const slots = Array.from({ length: CARGO_SLOTS }, (_, index) => {
      const relic = state.cargo[index];
      if (!relic) return '<div class="cargo-slot"></div>';
      const info = RELICS[relic.id];
      const bearer = bearers.find((card) => card.uid === relic.bearer);
      const who = bearer ? `Equipped · ${CREW[bearer.color].label} ${DEFS[bearer.defId].name}` : 'Unequipped';
      const action = relic.bearer ? `data-unequip="${relic.uid}"` : `data-equip="${relic.uid}"`;
      return `<button type="button" class="cargo-slot is-filled" ${action} title="${esc(info.name)} · ${esc(info.effect)} · ${esc(who)}">${info.emoji}</button>`;
    }).join('');
    const armed = state.cargo.find((relic) => relic.uid === state.armRelic && !relic.bearer);
    const picks = armed
      ? `<div class="cargo-pick">${bearers.map((card) => (
        `<button type="button" data-onto="${armed.uid}" data-card="${card.uid}">${esc(CREW[card.color].label)} ${esc(DEFS[card.defId].name)}</button>`
      )).join('')}</div>`
      : '';
    cargoEl.innerHTML = slots + picks;
  }
  if (zoneEls.main) {
    zoneEls.main.innerHTML = (state.zones.main || [])
      .map((id) => dieHtml(state.dice.get(id), false))
      .join('');
  }
  const blocked = state.mode === 'play' && mustExtract();
  btnEnd.disabled = state.mode === 'fly';
  btnEnd.textContent = state.mode === 'fly' ? 'Flying…' : (state.mode === 'astrium' ? 'Fly on' : (blocked ? 'Extract first' : 'End Round'));
  gameScreen.classList.toggle('is-astrium', state.mode === 'astrium');
  viewEl.classList.toggle('is-shop', state.mode === 'astrium');
  renderShop();
  renderFocus();
  renderWeaponBay();
  renderCraft();
  renderPopup();
  renderPilePop();
  settleHand(previousHand, arrivals);
}

function shopOfferHtml(offer, row, index) {
  const bought = offer.bought ? ' disabled' : '';
  const price = `✦ ${amountText(offer.price)}`;
  if (row === 'crew') {
    const def = DEFS[offer.defId];
    return `<button type="button" class="shop-card${offer.bought ? ' is-bought' : ''}" data-shop="crew" data-index="${index}"${bought}>
      <span class="shop-card__portrait">
        <img src="${BODY_SRC[offer.color]}" alt="" draggable="false">
        <img src="img/h0.png" alt="" draggable="false">
      </span>
      <strong>${esc(def.name)}</strong>
      <span>${esc(CREW[offer.color].label)} · ${esc(def.rarity)} · slot ${esc(offer.slot)}</span>
      <span>${esc(def.ability)}</span>
      <span class="shop-card__price">${offer.bought ? 'Hired' : price}</span>
    </button>`;
  }
  if (row === 'casings') {
    const def = scaledCasing(offer.casingId, offer.level);
    const icon = missileIcon(def.model ?? 0, { casing: true });
    return `<button type="button" class="shop-card${offer.bought ? ' is-bought' : ''}" data-shop="casings" data-index="${index}"${bought}>
      <span class="shop-card__mark shop-card__mark--missile" aria-hidden="true">${icon ? `<img src="${icon.src}" alt="">` : '✸'}</span>
      <strong>${esc(def.name)} casing</strong>
      <span>${esc(def.rarity)} · lvl ${def.level} · slot ${esc(offer.slot)}</span>
      <span>✸ ${def.damage} · ${esc(costText(def.cost))} to craft · ${esc(def.text)}</span>
      <span class="shop-card__price">${offer.bought ? 'Bought' : price}</span>
    </button>`;
  }
  const relic = RELICS[offer.relicId];
  return `<button type="button" class="shop-card${offer.bought ? ' is-bought' : ''}" data-shop="relics" data-index="${index}"${bought}>
    <span class="shop-card__mark" aria-hidden="true">${relic.emoji}</span>
    <strong>${esc(relic.name)}</strong>
    <span>${esc(String(relic.rarity).toLowerCase())} · slot ${esc(offer.slot)}</span>
    <span>${esc(relic.effect)}</span>
    <span class="shop-card__price">${offer.bought ? 'Bought' : price}</span>
  </button>`;
}

function renderShop() {
  const el = document.getElementById('shop');
  if (!el) return;
  const open = state.mode === 'astrium' && state.shop;
  el.hidden = !open;
  if (!open) return;
  const note = state.shop.retired
    ? 'One crew retired this round.'
    : 'Retire one crew from your hand: they leave the run, and you gain 1 energy plus their Astrium cost.';
  el.innerHTML = `
    <div class="shop__panel">
      <div class="shop__head">
        <h2>Shop</h2>
        <p>${esc(note)}</p>
      </div>
      <section>
        <h3>Crew · Amenity ${state.amenity.level}</h3>
        <div class="shop__row">${state.shop.crew.map((offer, index) => shopOfferHtml(offer, 'crew', index)).join('')}</div>
      </section>
      <section>
        <h3>Relics · CPU ${state.cpu.level}</h3>
        <div class="shop__row">${state.shop.relics.map((offer, index) => shopOfferHtml(offer, 'relics', index)).join('')}</div>
      </section>
      <section>
        <h3>Casings</h3>
        <div class="shop__row">${(state.shop.casings || []).map((offer, index) => shopOfferHtml(offer, 'casings', index)).join('')}</div>
      </section>
    </div>
  `;
}

function crewSpriteScale() {
  const gap = view.scale * (0.5 + HEX_R * 0.5);
  return (gap / (SPRITE_H - HEAD_TOP)) * 0.765;
}

function ensureSpriteStage() {
  if (document.getElementById('spriteStage')) return;
  const stage = document.createElement('div');
  stage.id = 'spriteStage';
  const back = document.createElement('canvas');
  const field = document.createElement('div');
  field.id = 'fieldSprites';
  const dragLayer = document.createElement('div');
  dragLayer.id = 'dragSprite';
  const front = document.createElement('canvas');
  stage.append(back, field, dragLayer, front);
  document.body.append(stage);
  try {
    bubbleBack = createBubbleLayer(back);
    bubbleFront = createBubbleLayer(front);
  } catch (err) {
    bubbleBack = null;
    bubbleFront = null;
  }
}

function makeActor(parent) {
  const el = document.createElement('div');
  el.className = 'crew-sprite';
  const body = document.createElement('img');
  body.className = 'crew-sprite__body';
  body.alt = '';
  body.draggable = false;
  body.width = SPRITE_W;
  body.height = SPRITE_H;
  body.style.transformOrigin = `${AXIS_X}px ${AXIS_Y}px`;
  const headOpen = document.createElement('img');
  headOpen.className = 'crew-sprite__head is-on';
  headOpen.src = 'img/h0.png';
  const headShut = document.createElement('img');
  headShut.className = 'crew-sprite__head';
  headShut.src = 'img/h1.png';
  for (const img of [headOpen, headShut]) {
    img.alt = '';
    img.draggable = false;
    img.width = SPRITE_W;
    img.height = SPRITE_H;
  }
  el.append(body, headOpen, headShut);
  parent.append(el);
  return {
    el,
    body,
    headOpen,
    headShut,
    x: 0,
    y: 0,
    prevX: 0,
    angle: 0,
    angleVel: 0,
    blinkUntil: 0,
    nextBlink: performance.now() + Math.random() * BLINK_EVERY,
    scale: 1,
    color: '',
    fresh: true,
  };
}

function setActorColor(actor, color) {
  if (actor.color === color) return;
  actor.color = color;
  actor.body.src = BODY_SRC[color] || BODY_SRC.red;
}

function setEyes(actor, shut) {
  actor.headOpen.classList.toggle('is-on', !shut);
  actor.headShut.classList.toggle('is-on', shut);
}

function stepActor(actor, dt, now) {
  const track = actor.trackX == null ? actor.x : actor.trackX;
  const prev = actor.prevTrack == null ? track : actor.prevTrack;
  const vx = dt > 0 ? (track - prev) / dt : 0;
  actor.prevTrack = track;
  actor.prevX = actor.x;
  if (reduceMotion) {
    actor.angle = 0;
    actor.angleVel = 0;
    actor.blinkUntil = 0;
  } else {
    const target = Math.max(-BODY_MAX_TILT, Math.min(BODY_MAX_TILT, -vx * BODY_SWAY));
    const accel = BODY_SPRING * (target - actor.angle) - BODY_DAMPING * actor.angleVel;
    actor.angleVel += accel * dt;
    actor.angle += actor.angleVel * dt;
    if (actor.angle > BODY_MAX_TILT) {
      actor.angle = BODY_MAX_TILT;
      if (actor.angleVel > 0) actor.angleVel = 0;
    } else if (actor.angle < -BODY_MAX_TILT) {
      actor.angle = -BODY_MAX_TILT;
      if (actor.angleVel < 0) actor.angleVel = 0;
    }
    if (!actor.blinkUntil && now >= actor.nextBlink) {
      actor.blinkUntil = now + BLINK_HOLD;
      actor.nextBlink = now + BLINK_EVERY;
    }
    if (actor.blinkUntil && now >= actor.blinkUntil) actor.blinkUntil = 0;
  }
  actor.body.style.transform = `rotate(${actor.angle}rad)`;
  setEyes(actor, actor.blinkUntil > now);
  const scale = actor.scale;
  actor.el.style.transform = actor.mirror
    ? `translate(${actor.x + SPRITE_W * scale}px, ${actor.y}px) scale(${-scale}, ${scale})`
    : `translate(${actor.x}px, ${actor.y}px) scale(${scale})`;
}

function helmetItem(actor, originX, originY, opacity, zBias) {
  const scale = actor.scale;
  const rawX = originX + actor.x + (AXIS_X + HELMET.x) * scale;
  const centerX = originX + actor.x + (SPRITE_W * scale) / 2;
  return {
    screenX: actor.mirror ? centerX - (rawX - centerX) : rawX,
    screenY: originY + actor.y + (AXIS_Y + HELMET.y) * scale,
    z: HELMET.z * scale + zBias,
    scaleX: HELMET.scaleX * scale,
    scaleY: HELMET.scaleY * scale,
    scaleZ: HELMET.scaleZ * scale,
    opacity,
    color: HELMET.color,
  };
}

function ensureDragActor() {
  if (!dragActor) dragActor = makeActor(document.getElementById('dragSprite'));
  return dragActor;
}

function updateCrewSprites(now, dt) {
  const stage = document.getElementById('spriteStage');
  if (!stage || !spritesReady || !state) return;
  if (state.mode === 'astrium') {
    stage.classList.remove('is-on');
    return;
  }
  stage.classList.add('is-on');
  const field = document.getElementById('fieldSprites');
  const rect = viewEl.getBoundingClientRect();
  field.style.left = `${rect.left}px`;
  field.style.top = `${rect.top}px`;
  field.style.width = `${rect.width}px`;
  field.style.height = `${rect.height}px`;

  const scale = crewSpriteScale();
  const focusRock = state.openKey ? state.asteroids.get(state.openKey) : null;
  const { first, last } = columnWindow();
  const seen = new Set();
  const back = [];
  const front = [];

  for (const ch of crewList()) {
    seen.add(ch.uid);
    let actor = crewActors.get(ch.uid);
    if (!actor) {
      actor = makeActor(field);
      crewActors.set(ch.uid, actor);
    }
    const shown = cellShown(ch.col, ch.row, focusRock, first, last);
    actor.el.hidden = !shown;
    if (!shown) {
      actor.fresh = true;
      continue;
    }
    setActorColor(actor, ch.color);
    const center = hexCenter(ch.col, ch.row);
    const leaving = crewIsLeaving(ch.uid) ? departPose(ch, now) : null;
    const flight = arrivals.get(ch.uid);
    let place = center;
    if (flight && !leaving) {
      const t = Math.min(1, (now - flight.t0) / flight.dur);
      const eased = 1 - (1 - t) ** 3;
      place = {
        x: flight.x + (center.x - flight.x) * eased,
        y: flight.y + (center.y - flight.y) * eased,
      };
      if (t >= 1) arrivals.delete(ch.uid);
    }
    const screen = worldToScreen(leaving ? leaving.x : place.x, leaving ? leaving.y : place.y);
    actor.trackX = leaving ? leaving.x : center.x;
    actor.el.style.opacity = leaving ? String(leaving.opacity) : '';
    const { baseTop } = crewDiceLayout(screen, ch.slots.length);
    const zoom = Math.max(0, Math.min(1, drillBadgeMul() - 1));
    actor.x = screen.x - (SPRITE_W * scale) / 2 - (2 + zoom * 4);
    actor.y = baseTop - SPRITE_H * scale;
    actor.scale = scale;
    actor.mirror = crewMirrored(ch);
    actor.el.style.filter = '';
    if (actor.fresh) {
      actor.prevX = actor.x;
      actor.prevTrack = actor.trackX;
      actor.fresh = false;
    }
    stepActor(actor, dt, now);
    back.push(helmetItem(actor, rect.left, rect.top, HELMET.opacityBack, 0));
    front.push(helmetItem(actor, rect.left, rect.top, HELMET.opacityFront, 0));
  }

  for (const [uid, actor] of crewActors) {
    if (seen.has(uid)) continue;
    actor.el.remove();
    crewActors.delete(uid);
  }

  if (drag && drag.kind === 'card') {
    const actor = ensureDragActor();
    if (drag.snap) {
      actor.blinkUntil = now + BLINK_HOLD;
      actor.nextBlink = now + BLINK_EVERY;
      actor.angle = 0;
      actor.angleVel = 0;
    }
    setActorColor(actor, drag.color);
    actor.x = drag.clientX - GRAB_X * scale;
    actor.y = drag.clientY - GRAB_Y * scale;
    actor.scale = scale;
    actor.mirror = false;
    if (drag.snap) actor.prevX = actor.x;
    drag.snap = false;
    actor.el.hidden = false;
    ghostEl.hidden = true;
    stepActor(actor, dt, now);
    back.push(helmetItem(actor, 0, 0, HELMET.opacityBack, 8));
    front.push(helmetItem(actor, 0, 0, HELMET.opacityFront, 8));
  } else if (dragActor) {
    dragActor.el.hidden = true;
  }

  if (bubbleBack) bubbleBack.render(back);
  if (bubbleFront) bubbleFront.render(front);
}

function preloadSprites() {
  ensureSpriteStage();
  const srcs = [...new Set([...Object.values(BODY_SRC), 'img/h0.png', 'img/h1.png'])];
  Promise.all(srcs.map((src) => new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      spriteImages.set(src, img);
      resolve();
    };
    img.onerror = () => reject(src);
    img.src = src;
  }))).then(() => {
    spritesReady = true;
  }).catch(() => {
    spritesReady = false;
  });
}

function localPoint(event) {
  const rect = overlay.getBoundingClientRect();
  return { x: event.clientX - rect.left, y: event.clientY - rect.top };
}

function handCardEls() {
  return [...handEl.querySelectorAll('.dossier')];
}

function handCentersX(widths, overlap, containerW) {
  const n = widths.length;
  if (n === 0) return [];
  if (n === 1) return [containerW / 2];
  let total = widths[0];
  for (let i = 1; i < n; i++) total += widths[i] - overlap;
  let cursor = (containerW - total) / 2;
  const centers = [cursor + widths[0] / 2];
  for (let i = 1; i < n; i++) {
    cursor += widths[i - 1] - overlap;
    centers.push(cursor + widths[i] / 2);
  }
  return centers;
}

function handArcLayouts(count) {
  if (count <= 0) return [];
  const hoverIndex = handFan ? handFan.index : handHover;
  const w = Math.max(1, handEl.clientWidth);
  const cardW = handCardEls()[0]?.offsetWidth || 231;
  const expanded = hoverIndex >= 0 && hoverIndex < count;
  const widths = Array.from({ length: count }, () => cardW);
  const overlap = cardW * HAND_OVERLAP;
  const arcRad = (HAND_ARC_DEG * Math.PI) / 180;
  const radius = w / (2 * Math.sin(arcRad / 2));
  const halfArc = arcRad / 2;
  return handCentersX(widths, overlap, w).map((cx0, i) => {
    let cx = cx0;
    if (handFan && i === handFan.index) cx = handFan.centerX;
    const relX = cx - w / 2;
    const angleRad = Math.max(-halfArc, Math.min(halfArc, Math.asin(Math.max(-1, Math.min(1, relX / radius)))));
    const rotate = halfArc === 0 ? 0 : (angleRad / halfArc) * HAND_ARC_MAX_ROTATE;
    const arcDrop = radius * (1 - Math.cos(angleRad));
    const isHover = expanded && i === hoverIndex;
    let zIndex = 10 + i;
    if (isHover) zIndex = 200;
    if (handFan && i === handFan.index) zIndex = 250;
    return {
      left: cx - cardW / 2,
      centerX: cx,
      rotate,
      translateY: isHover ? 0 : arcDrop,
      scale: 1,
      zIndex,
    };
  });
}

function cardPeek(card) {
  const frame = card.querySelector('.dossier__frame');
  if (!frame) return card.offsetHeight;
  return card.clientTop + frame.offsetTop + frame.offsetHeight;
}

function layoutHandFan(instant) {
  const cards = handCardEls();
  let peek = 0;
  for (const card of cards) {
    if (card.classList.contains('is-deploying')) continue;
    const next = cardPeek(card);
    if (next) {
      peek = next;
      break;
    }
  }
  if (peek) handPeekPx = peek;
  else peek = handPeekPx;
  if (peek) {
    const border = handEl.offsetHeight - handEl.clientHeight;
    const next = peek + border;
    if (Math.abs(handEl.offsetHeight - next) > 1) handEl.style.height = `${next}px`;
  }
  const layouts = handArcLayouts(cards.length);
  cards.forEach((card, i) => {
    const layout = layouts[i];
    if (!layout) return;
    card.dataset.handIndex = String(i);
    const deploying = !!(handFan && handFan.pull && handFan.index === i);
    if (card.classList.contains('is-deploying') !== deploying) handCollapseUntil = performance.now() + HAND_COLLAPSE_MS;
    const nextTransition = instant ? 'none' : '';
    if (card.style.transition !== nextTransition) card.style.transition = nextTransition;
    card.classList.toggle('is-deploying', deploying);
    const raised = (handFan && handFan.index === i) || handHover === i;
    const artBottom = deploying ? peek : (cardPeek(card) || peek);
    const hidden = Math.max(0, card.offsetHeight - artBottom);
    const lift = raised ? -(hidden + HAND_RAISE_MARGIN) : 0;
    const dragY = handFan && handFan.index === i ? handFan.dragY : 0;
    card.style.left = `${layout.left}px`;
    card.style.zIndex = String(layout.zIndex);
    card.style.transform = `translateY(${layout.translateY + lift + dragY}px) rotate(${layout.rotate}deg) scale(${layout.scale})`;
    card.classList.toggle('is-dragging', !!(handFan && handFan.index === i));
    card.classList.toggle('is-raised', raised);
  });
  handEl.classList.toggle('is-dragging', !!handFan);
  syncHandTypeIcons();
}

/**
 * Type icons live as siblings of rotated cards (not descendants), so pixels stay
 * axis-aligned. Slots inside the banner only mark screen centers.
 */
function syncHandTypeIcons() {
  if (!handEl) return;
  const prev = new Map();
  for (const img of handEl.querySelectorAll(':scope > .hand-type-icon')) {
    prev.set(img.dataset.key, img);
  }
  if (gameScreen.hidden) {
    for (const img of prev.values()) img.remove();
    return;
  }
  const handRect = handEl.getBoundingClientRect();
  const size = TYPE_ICON_PX;
  const seen = new Set();
  for (const card of handCardEls()) {
    const slots = card.querySelectorAll('.dossier__type-slot');
    if (!slots.length) continue;
    const hide = card.classList.contains('is-deploying');
    const z = Number(card.style.zIndex) || 10;
    slots.forEach((slot, index) => {
      const key = `${card.dataset.card}:${index}`;
      seen.add(key);
      let img = prev.get(key);
      if (!img) {
        img = document.createElement('img');
        img.className = 'hand-type-icon';
        img.dataset.key = key;
        img.alt = '';
        img.draggable = false;
        handEl.appendChild(img);
      }
      const type = slot.dataset.type || '';
      if (img.dataset.type !== type) {
        img.dataset.type = type;
        img.src = typeIconUrl(type);
        img.title = type;
      }
      if (hide) {
        img.hidden = true;
        return;
      }
      const rect = slot.getBoundingClientRect();
      if (rect.width < 1 || rect.height < 1) {
        img.hidden = true;
        return;
      }
      const x = Math.round(rect.left + rect.width / 2 - handRect.left - size / 2);
      const y = Math.round(rect.top + rect.height / 2 - handRect.top - size / 2);
      img.hidden = false;
      img.width = size;
      img.height = size;
      img.style.zIndex = String(z + 1);
      img.style.transform = `translate(${x}px, ${y}px)`;
    });
  }
  for (const [key, img] of prev) {
    if (!seen.has(key)) img.remove();
  }
}

function deckOriginInHand() {
  const pile = document.getElementById('deckPile');
  const hand = handEl.getBoundingClientRect();
  const cardW = handCardEls()[0]?.offsetWidth || 231;
  if (!pile || hand.width <= 0) return { left: 12, dy: -180 };
  const box = pile.getBoundingClientRect();
  return {
    left: box.left + box.width / 2 - hand.left - cardW / 2,
    dy: box.top + box.height / 2 - hand.top - 40,
  };
}

function settleHand(previousHand, arrivals) {
  layoutHandFan(true);
  const flying = arrivals.length && !reduceMotion && !handFan;
  if (!flying) {
    requestAnimationFrame(() => {
      if (handFan) return;
      for (const card of handCardEls()) card.style.transition = '';
    });
    return;
  }
  const from = deckOriginInHand();
  const finals = handCardEls().map((card) => ({
    card,
    left: card.style.left,
    transform: card.style.transform,
    z: card.style.zIndex,
  }));
  for (const item of finals) {
    const uid = item.card.dataset.card;
    const prev = previousHand.get(uid);
    item.card.style.transition = 'none';
    if (arrivals.includes(uid)) {
      item.card.style.left = `${from.left}px`;
      item.card.style.transform = `translateY(${from.dy}px) rotate(0deg) scale(1)`;
      item.card.style.zIndex = '300';
    } else if (prev?.left) {
      item.card.style.left = prev.left;
      if (prev.transform) item.card.style.transform = prev.transform;
    }
  }
  for (const item of finals) item.card.getBoundingClientRect();
  for (const item of finals) {
    item.card.style.transition = '';
    item.card.style.left = item.left;
    item.card.style.transform = item.transform;
    item.card.style.zIndex = item.z;
  }
}

function pointerInHandZone(card, clientY) {
  const rect = card.getBoundingClientRect();
  if (rect.height <= 0) return true;
  return (clientY - rect.top) / rect.height <= HAND_DRAG_ZONE;
}

function beginHandFan(cardUid, event) {
  const cards = handCardEls();
  const index = cards.findIndex((card) => card.dataset.card === cardUid);
  if (index < 0) return;
  const card = cards[index];
  handHover = index;
  const layout = handArcLayouts(cards.length)[index];
  const rect = handEl.getBoundingClientRect();
  handFan = {
    index,
    cardUid,
    pointerId: event.pointerId,
    grabOffsetX: event.clientX - rect.left - (layout?.centerX ?? 0),
    centerX: layout?.centerX ?? 0,
    dragY: 0,
    pull: false,
    denied: false,
    lockedX: layout?.centerX ?? 0,
    anchorY: pointerInHandZone(card, event.clientY) ? event.clientY : null,
  };
  try { card.setPointerCapture(event.pointerId); } catch (_) { /* window move still tracks the fan */ }
  layoutHandFan();
}

function stepHandFan(event) {
  if (!handFan || event.pointerId !== handFan.pointerId || !state) return;
  const card = handCardEls()[handFan.index];
  if (!card) return;
  let zoneDy = 0;
  let clamped = 0;
  if (pointerInHandZone(card, event.clientY)) {
    if (handFan.anchorY == null) handFan.anchorY = event.clientY;
    zoneDy = event.clientY - handFan.anchorY;
    clamped = Math.max(-HAND_DRAG_MAX, Math.min(HAND_DRAG_MAX, zoneDy));
  } else {
    handFan.anchorY = null;
  }
  const pullTrigger = HAND_DRAG_MAX + HAND_PULL_LEEWAY;
  if (!handFan.pull && zoneDy <= -pullTrigger) {
    const held = state.hand.find((item) => item.uid === handFan.cardUid);
    const cost = held ? energyCost(DEFS[held.defId]) : 0;
    const can = held && state.mode === 'play' && (DEBUG || cost <= state.energy);
    if (can) {
      handFan.pull = true;
      handFan.lockedX = handFan.centerX;
      if (!drag || drag.cardUid !== handFan.cardUid) startCardDrag(handFan.cardUid, event);
    } else if (held && state.mode === 'play' && !handFan.denied) {
      handFan.denied = true;
      pushLog(`Need ${cost} energy for ${DEFS[held.defId].name}`);
    }
  }
  if (handFan.pull) {
    handFan.centerX = handFan.lockedX;
    handFan.dragY = -HAND_DRAG_MAX;
    if (zoneDy > -pullTrigger + 6) {
      handFan.pull = false;
      if (drag && drag.kind === 'card') cancelDrag();
      handFan.dragY = clamped;
    }
  } else {
    handFan.centerX = handFan.lockedX;
    handFan.dragY = clamped;
  }
  layoutHandFan();
}

function endHandFan() {
  const card = handFan ? handCardEls()[handFan.index] : null;
  if (card && handFan) {
    try {
      if (card.hasPointerCapture?.(handFan.pointerId)) card.releasePointerCapture(handFan.pointerId);
    } catch (_) { /* capture may already be gone */ }
    card.classList.remove('is-dragging');
    card.style.transition = '';
  }
  handEl.classList.remove('is-dragging');
  handFan = null;
  handHover = -1;
  if (card) void card.offsetWidth;
  layoutHandFan();
}

function hideDropLine() {
  const svg = document.getElementById('dropLine');
  const path = document.getElementById('dropLinePath');
  if (path) path.removeAttribute('d');
  if (!svg) return;
  svg.hidden = true;
  svg.classList.remove('is-valid', 'is-invalid');
}

function cancelDrag() {
  drag = null;
  ghostEl.hidden = true;
  hideDropLine();
  if (dragActor) dragActor.el.hidden = true;
  document.body.classList.remove('is-dragging');
}

function hoverHex(event) {
  if (!drag || drag.kind !== 'card') return null;
  const point = localPoint(event);
  const hex = hexAt(point.x, point.y);
  if (!hex) return null;
  return drag.legal.find((item) => item.col === hex.col && item.row === hex.row) || null;
}

function syncDropLine() {
  const svg = document.getElementById('dropLine');
  const path = document.getElementById('dropLinePath');
  const orb = document.getElementById('dropLineOrb');
  if (!svg || !drag || drag.kind !== 'card' || !handFan?.pull) {
    hideDropLine();
    return;
  }
  const card = handEl.querySelector(`[data-card="${drag.cardUid}"]`);
  const from = card ? card.getBoundingClientRect() : null;
  const x1 = from ? from.left + from.width / 2 : drag.clientX;
  const y1 = from ? from.bottom : drag.clientY;
  const midX = from ? from.left + from.width / 2 : drag.clientX;
  const midY = from ? from.top + from.height / 2 : drag.clientY;
  const x2 = drag.clientX;
  const y2 = drag.clientY;
  const cpx = 2 * midX - 0.5 * (x1 + x2);
  const cpy = 2 * midY - 0.5 * (y1 + y2);
  svg.setAttribute('viewBox', `0 0 ${window.innerWidth} ${window.innerHeight}`);
  svg.hidden = false;
  svg.classList.toggle('is-valid', !!drag.hover);
  svg.classList.toggle('is-invalid', !drag.hover);
  path.setAttribute('d', `M ${x1} ${y1} Q ${cpx} ${cpy} ${x2} ${y2}`);
  orb.setAttribute('cx', String(x2));
  orb.setAttribute('cy', String(y2));
}

function beginArrival(uid, event) {
  const point = localPoint(event);
  const world = screenToWorld(point.x, point.y);
  arrivals.set(uid, {
    x: world.x,
    y: world.y,
    t0: performance.now(),
    dur: reduceMotion ? 1 : 460,
  });
}

function handSlotIndex(clientX, clientY) {
  const handRect = handEl.getBoundingClientRect();
  if (clientY < handRect.top || clientY > handRect.bottom) return -1;
  const x = clientX - handRect.left;
  const cards = handCardEls();
  let found = -1;
  cards.forEach((card, i) => {
    const left = parseFloat(card.style.left) || 0;
    if (x >= left && x <= left + card.offsetWidth) found = i;
  });
  return found;
}

function updateHandHover(event) {
  if (handFan) return;
  const cards = handCardEls();
  const visual = document.elementFromPoint(event.clientX, event.clientY)?.closest?.('.dossier');
  let index = visual && cards.includes(visual) ? cards.indexOf(visual) : handSlotIndex(event.clientX, event.clientY);
  if (index >= 0 && !visual) {
    const card = cards[index];
    const handRect = handEl.getBoundingClientRect();
    const left = parseFloat(card.style.left) || 0;
    const t = (event.clientX - handRect.left - left) / card.offsetWidth;
    if (t < HAND_HOVER_EDGE || t > 1 - HAND_HOVER_EDGE) index = handHover === index ? -1 : handHover;
  }
  if (index === handHover) return;
  handHover = index;
  layoutHandFan();
}

function onPointerMove(event) {
  mapPointer = { x: event.clientX, y: event.clientY };
  stepHandFan(event);
  if (!handFan) updateHandHover(event);
  if (!drag) return;
  drag.clientX = event.clientX;
  drag.clientY = event.clientY;
  if (drag.kind === 'die') {
    const die = state.dice.get(drag.dieId);
    for (const el of document.querySelectorAll('[data-weapon-wedge], [data-weapon-slot]')) {
      const index = Number(el.dataset.weaponWedge ?? el.dataset.weaponSlot);
      const open = !state.weapons?.slots[index];
      el.classList.toggle('is-hot', !!die && !die.locked && open && Number(el.dataset.face) === die.value);
    }
  }
  drag.hover = hoverHex(event);
  drag.moved = true;
  if (drag.kind !== 'card' || !spritesReady) {
    ghostEl.style.left = `${event.clientX}px`;
    ghostEl.style.top = `${event.clientY}px`;
  }
  syncDropLine();
}

function onPointerUp(event) {
  if (drag && drag.kind === 'die') {
    const current = drag;
    cancelDrag();
    const point = localPoint(event);
    const hit = hitAt(point.x, point.y);
    const under = document.elementFromPoint(event.clientX, event.clientY);
    const slotEl = under?.closest?.('[data-weapon-slot]');
    const wedgeEl = under?.closest?.('[data-weapon-wedge]');
    const wedgeIndex = slotEl
      ? Number(slotEl.dataset.weaponSlot)
      : wedgeEl
        ? Number(wedgeEl.dataset.weaponWedge)
        : -1;
    if (wedgeIndex >= 0) {
      placeWeaponDie(current.dieId, wedgeIndex);
      weaponDropAt = performance.now();
      markDirty();
      return;
    }
    if (hit && hit.kind === 'slot') {
      const ch = state.crew.get(hit.charUid);
      const die = state.dice.get(current.dieId);
      if (ch && die && hit.face && die.value !== hit.face) pushLog('That die does not fit this slot');
      else if (ch && die && !slotAccepts(ch, hit.slotIndex, die)) pushLog('That die does not fit this slot');
      else placeDie(current.dieId, hit.charUid, hit.slotIndex);
    }
    markDirty();
    return;
  }
  const endingFan = !!(handFan && event.pointerId === handFan.pointerId);
  if (!endingFan && !(drag && drag.kind === 'card')) return;
  const current = drag && drag.kind === 'card' ? drag : null;
  cancelDrag();
  let placed = false;
  if (current) {
    const point = localPoint(event);
    const hex = hexAt(point.x, point.y);
    const legal = hex && current.legal.find((item) => item.col === hex.col && item.row === hex.row);
    if (legal && deploy(current.cardUid, hex.col, hex.row)) {
      beginArrival(current.cardUid, event);
      placed = true;
    }
  }
  if (endingFan) endHandFan();
  if (placed) markDirty();
}

function startCardDrag(cardUid, event) {
  const card = state.hand.find((item) => item.uid === cardUid);
  if (!card || state.mode !== 'play') return;
  const def = DEFS[card.defId];
  const cost = energyCost(def);
  if (!DEBUG && cost > state.energy) {
    pushLog(`Need ${cost} energy for ${def.name}`);
    markDirty();
    return;
  }
  drag = {
    kind: 'card',
    cardUid,
    color: card.color,
    legal: legalHexes(),
    moved: false,
    clientX: event.clientX,
    clientY: event.clientY,
    snap: true,
  };
  if (spritesReady) {
    const actor = ensureDragActor();
    const now = performance.now();
    actor.blinkUntil = now + BLINK_HOLD;
    actor.nextBlink = now + BLINK_EVERY;
    actor.angle = 0;
    actor.angleVel = 0;
    const scale = crewSpriteScale();
    actor.scale = scale;
    actor.x = event.clientX - GRAB_X * scale;
    actor.y = event.clientY - GRAB_Y * scale;
    actor.prevX = actor.x;
    actor.body.style.transform = 'rotate(0rad)';
    actor.el.style.transform = `translate(${actor.x}px, ${actor.y}px) scale(${scale})`;
    setActorColor(actor, card.color);
    setEyes(actor, true);
    actor.el.hidden = false;
    ghostEl.hidden = true;
  } else {
    ghostEl.className = 'card-ghost';
    ghostEl.textContent = def.name;
    ghostEl.hidden = false;
    ghostEl.style.left = `${event.clientX}px`;
    ghostEl.style.top = `${event.clientY}px`;
  }
  document.body.classList.add('is-dragging');
}

function startDieDrag(dieId, event) {
  const die = state.dice.get(dieId);
  if (!die || state.mode !== 'play') return;
  drag = { kind: 'die', dieId, moved: false };
  ghostEl.className = 'ghost die';
  ghostEl.innerHTML = dieFaceHtml(die.value);
  ghostEl.hidden = false;
  ghostEl.style.left = `${event.clientX}px`;
  ghostEl.style.top = `${event.clientY}px`;
  document.body.classList.add('is-dragging');
}

document.getElementById('btnStart').addEventListener('click', startGame);
function unequipRelic(relicUid) {
  const relic = state.cargo.find((item) => item.uid === relicUid);
  if (!relic) return;
  relic.bearer = null;
  state.armRelic = null;
  markDirty();
}

function equipRelic(relicUid, cardUid) {
  const relic = state.cargo.find((item) => item.uid === relicUid);
  const onBoard = state.crew.get(cardUid);
  const inHand = state.hand.find((card) => card.uid === cardUid);
  const inDiscard = state.discard.find((card) => card.uid === cardUid);
  const card = onBoard || inHand || inDiscard;
  if (!relic || !card || relic.bearer) return;
  relic.bearer = card.uid;
  if (onBoard) discardCrew(onBoard);
  else if (inHand) {
    state.hand = state.hand.filter((item) => item.uid !== card.uid);
    state.discard.push({ uid: card.uid, defId: card.defId, color: card.color });
  }
  state.armRelic = null;
  pushLog(`${RELICS[relic.id].name} equipped · ${DEFS[card.defId].name} trains`);
  markDirty();
}

document.getElementById('cargo').addEventListener('click', (event) => {
  if (!state || state.mode === 'fly') return;
  const equip = event.target.closest('[data-equip]');
  const onto = event.target.closest('[data-onto]');
  const off = event.target.closest('[data-unequip]');
  if (off) unequipRelic(off.dataset.unequip);
  else if (onto) equipRelic(onto.dataset.onto, onto.dataset.card);
  else if (equip) {
    state.armRelic = state.armRelic === equip.dataset.equip ? null : equip.dataset.equip;
    markDirty();
  }
});

btnEnd.addEventListener('click', () => {
  if (!state || state.mode === 'fly') return;
  if (state.attack && (state.attack.phase === 'rolling' || state.attack.phase === 'choose')) {
    pushLog('Finish or skip the attack');
    markDirty();
    return;
  }
  if (state.mode === 'play' && mustExtract()) {
    pushLog('Extract the crew on the asteroid about to leave the map.');
    markDirty();
    return;
  }
  if (state.mode === 'astrium' || !shopThisRound()) startFly();
  else beginAstrium();
});

document.getElementById('rockDeck').addEventListener('click', (event) => {
  if (!state || state.mode !== 'play') return;
  const extract = event.target.closest('[data-extract]');
  if (extract) {
    beginExtract(extract.dataset.extract);
    markDirty();
    return;
  }
  if (event.target.closest('[data-confirm-close]')) {
    closeExtract(true);
    markDirty();
    return;
  }
  if (event.target.closest('[data-close-extract]')) {
    closeExtract(false);
    markDirty();
    return;
  }
  const buy = event.target.closest('[data-buy]');
  if (buy && !buy.disabled) {
    buyExtract(buy.dataset.buy);
    markDirty();
  }
});

document.getElementById('deckPile')?.addEventListener('click', () => togglePile('deck'));
document.getElementById('discardPile')?.addEventListener('click', () => togglePile('discard'));
document.getElementById('btnCraft')?.addEventListener('click', () => toggleCraft());
document.getElementById('weaponBay')?.addEventListener('click', (event) => {
  const slot = event.target.closest('[data-weapon-slot]');
  if (!slot || !state || performance.now() - weaponDropAt < 400) return;
  const index = Number(slot.dataset.weaponSlot);
  if (undoWeaponDie(index)) markDirty();
  else if (state.weapons.slots[index]) pushLog('That die locked when the round ended');
});
document.getElementById('craftPop')?.addEventListener('click', (event) => {
  if (event.target.closest('[data-craft-close]')) {
    toggleCraft();
    return;
  }
  const craft = event.target.closest('[data-craft]');
  const replace = event.target.closest('[data-replace]');
  const salvage = event.target.closest('[data-salvage]');
  const ore = event.target.closest('[data-craft-ore]');
  const bankCraft = event.target.closest('[data-bank-craft]');
  if (craft) {
    state.craftPick = state.craftPick === craft.dataset.craft ? null : craft.dataset.craft;
    state.craftOre = null;
    state.craftBankUid = null;
    markDirty();
    return;
  }
  if (bankCraft) {
    const item = state.weapons.bank.find((entry) => entry.uid === bankCraft.dataset.bankCraft);
    if (!item || item.kind !== 'casing') return;
    state.craftPick = item.id;
    state.craftBankUid = item.uid;
    state.craftOre = null;
    markDirty();
    return;
  }
  if (ore) {
    state.craftOre = ore.dataset.craftOre;
    markDirty();
    return;
  }
  if (replace) craftReplace(Number(replace.dataset.replace));
  if (salvage) salvageMissile(salvage.dataset.salvage);
});
focusNav.addEventListener('click', (event) => {
  if (!state) return;
  if (event.target.closest('[data-attack-start]')) beginAttack();
  else if (event.target.closest('[data-attack-fire]')) confirmAttack();
});
focusNav.addEventListener('pointerdown', (event) => {
  const btn = event.target.closest('[data-skip-hold]');
  if (!btn || !state?.attack || state.attack.phase !== 'choose') return;
  event.preventDefault();
  state.attack.holding = true;
  state.attack.holdMs = 0;
  state.attack.holdAt = performance.now();
  const finish = () => {
    if (!state?.attack) return;
    state.attack.holding = false;
    state.attack.holdMs = 0;
    markDirty();
  };
  const onUp = () => {
    window.removeEventListener('pointerup', onUp);
    window.removeEventListener('pointercancel', onUp);
    finish();
  };
  window.addEventListener('pointerup', onUp);
  window.addEventListener('pointercancel', onUp);
});

handEl.addEventListener('pointerdown', (event) => {
  if (event.button !== 0) return;
  if (event.target.closest('[data-retire]')) return;
  const card = event.target.closest('[data-card]');
  if (!card || !state || state.mode === 'fly') return;
  event.preventDefault();
  beginHandFan(card.dataset.card, event);
});

window.addEventListener('resize', () => layoutHandFan());

handEl.addEventListener('click', (event) => {
  const btn = event.target.closest('[data-retire]');
  if (!btn || !state) return;
  retireCrew(btn.dataset.retire);
  markDirty();
});

document.getElementById('shop').addEventListener('click', (event) => {
  const btn = event.target.closest('[data-shop]');
  if (!btn || !state || state.mode !== 'astrium') return;
  buyShop(btn.dataset.shop, Number(btn.dataset.index));
  markDirty();
});

diceBarEl.addEventListener('pointerdown', (event) => {
  const die = event.target.closest('[data-die]');
  if (!die || die.dataset.placed === '1') return;
  event.preventDefault();
  startDieDrag(die.dataset.die, event);
});

diceBarEl.addEventListener('pointerover', (event) => {
  const zone = event.target.closest('[data-zone]');
  zoneHover = zone ? zone.dataset.zone : null;
});

diceBarEl.addEventListener('pointerout', (event) => {
  if (event.relatedTarget && diceBarEl.contains(event.relatedTarget)) return;
  zoneHover = null;
});

dialogEl.addEventListener('pointerdown', (event) => {
  const die = event.target.closest('[data-die]');
  if (!die || die.dataset.placed === '1') return;
  event.preventDefault();
  startDieDrag(die.dataset.die, event);
});

dialogEl.addEventListener('click', (event) => {
  if (event.target.closest('[data-close-dig]')) {
    closeDigPop();
    return;
  }
  if (event.target.closest('[data-confirm-close]')) {
    closeExtract(true);
    markDirty();
    return;
  }
  if (event.target.closest('[data-close-extract]')) {
    closeExtract(false);
    markDirty();
    return;
  }
  const buy = event.target.closest('[data-buy]');
  if (buy && !buy.disabled) {
    buyExtract(buy.dataset.buy);
    markDirty();
    return;
  }
  if (event.target.closest('[data-close]')) {
    state.openKey = null;
    markDirty();
    return;
  }
  const placed = event.target.closest('[data-die][data-placed="1"]');
  if (placed) {
    if (placed.dataset.locked === '1') {
      pushLog('That die locked when the round ended');
    } else {
      undoDie(placed.dataset.die);
    }
    markDirty();
    return;
  }
  const drillBtn = event.target.closest('[data-drill]');
  if (drillBtn && !drillBtn.disabled) {
    drill(state.crew.get(drillBtn.dataset.drill));
    markDirty();
  }
});

overlay.addEventListener('pointerdown', (event) => {
  if (openPile || !state || drag) return;
  const point = localPoint(event);
  const hit = hitAt(point.x, point.y);
  if (state.mode === 'astrium') {
    if (hit?.kind === 'offer') claimOffer(hit);
    return;
  }
  if (state.mode !== 'play') return;
  if (hit && hit.kind === 'die' && !hit.placed) {
    event.preventDefault();
    startDieDrag(hit.dieId, event);
    return;
  }
  mapDown = {
    ...point,
    id: event.pointerId,
    undoId: hit && hit.kind === 'die' && hit.placed ? hit.dieId : null,
  };
});

overlay.addEventListener('pointerup', (event) => {
  if (!mapDown || mapDown.id !== event.pointerId || drag) {
    mapDown = null;
    return;
  }
  const point = localPoint(event);
  const moved = Math.hypot(point.x - mapDown.x, point.y - mapDown.y);
  const undoId = mapDown.undoId;
  mapDown = null;
  if (moved > 6 || !state || state.mode !== 'play') return;
  if (undoId) {
    const die = state.dice.get(undoId);
    if (die?.locked) pushLog('That die locked when the round ended');
    else undoDie(undoId);
    markDirty();
    return;
  }
  const hitNow = hitAt(point.x, point.y);
  if (hitNow?.kind === 'missile' && state.attack?.phase === 'choose') {
    toggleMissile(hitNow.wedge);
    return;
  }
  const hex = hexAt(point.x, point.y);
  if (hex && state.enemies.has(keyOf(hex.col, hex.row))) {
    openEnemy(keyOf(hex.col, hex.row));
    return;
  }
  if (state.openEnemy) {
    const enemy = state.enemies.get(state.openEnemy);
    if (!hex || !enemy || hexDistance(hex.col, hex.row, enemy.col, enemy.row) > 1) closeFocus();
    return;
  }
  const focus = state.openKey ? state.asteroids.get(state.openKey) : null;
  if (focus && (!hex || hexDistance(hex.col, hex.row, focus.col, focus.row) > 1)) {
    closeFocus();
    return;
  }
  if (!hex) return;
  const rock = state.asteroids.get(keyOf(hex.col, hex.row));
  if (rock) {
    if (state.openKey !== rock.key) openRock(rock.key);
    return;
  }
  const ch = crewAt(hex.col, hex.row);
  if (ch && state.openKey !== ch.asteroidKey) openRock(ch.asteroidKey);
});

window.addEventListener('pointermove', onPointerMove);
window.addEventListener('pointerout', (event) => {
  if (!event.relatedTarget) mapPointer = null;
});
window.addEventListener('pointerup', onPointerUp);
window.addEventListener('pointercancel', onPointerUp);
window.addEventListener('pointercancel', () => cancelDrag());
focusBack.addEventListener('click', () => closeFocus());
document.getElementById('rockDeckCollect').addEventListener('click', () => collectDig());

let wheelLock = 0;

function rockForHex(hex) {
  if (!hex) return null;
  const rock = state.asteroids.get(keyOf(hex.col, hex.row));
  if (rock) return rock;
  const ch = crewAt(hex.col, hex.row);
  if (ch) return state.asteroids.get(ch.asteroidKey) || null;
  return hostFor(hex.col, hex.row);
}

viewEl.addEventListener('wheel', (event) => {
  if (openPile || event.ctrlKey || !state || state.mode !== 'play') return;
  if (event.deltaY === 0) return;
  const now = performance.now();
  if (now < wheelLock) {
    event.preventDefault();
    return;
  }
  if (state.openKey || state.openEnemy) {
    if (event.deltaY > 0) {
      event.preventDefault();
      wheelLock = now + 420;
      closeFocus();
    }
    return;
  }
  if (event.deltaY > 0) return;
  const point = localPoint(event);
  const hex = hexAt(point.x, point.y);
  if (hex && state.enemies.has(keyOf(hex.col, hex.row))) {
    event.preventDefault();
    wheelLock = now + 420;
    openEnemy(keyOf(hex.col, hex.row));
    return;
  }
  const rock = rockForHex(hex);
  if (!rock) return;
  event.preventDefault();
  wheelLock = now + 420;
  openRock(rock.key);
}, { passive: false });

window.addEventListener('keydown', (event) => {
  if (openPile || state?.craftOpen) return;
  if (!state || (!state.openKey && !state.openEnemy)) return;
  if (event.key === 'Escape' || event.key === 'ArrowDown') {
    event.preventDefault();
    closeFocus();
  } else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
    event.preventDefault();
  }
});

new ResizeObserver(() => {
  if (!gameScreen.hidden) syncView();
  if (openPile || state?.craftOpen) placePilePop();
}).observe(viewEl);

let lastSpin = 0;
function frame(now) {
  requestAnimationFrame(frame);
  if (gameScreen.hidden) {
    const tip = document.getElementById('mapTip');
    if (tip) tip.hidden = true;
    document.getElementById('spriteStage')?.classList.remove('is-on');
    hideSlotLayer();
    hidePhaseLayer();
    hideDrillBadges();
    hideHpBadges();
    const deck = document.getElementById('rockDeck');
    if (deck) deck.hidden = true;
    return;
  }
  const rect = viewEl.getBoundingClientRect();
  const cssW = Math.round(rect.width);
  const cssH = Math.round(rect.height);
  if (cssW !== view.cssW || cssH !== view.cssH || view.cssW === 0) syncView();
  if (focusAnim) {
    const t = Math.min(1, (now - focusAnim.t0) / focusAnim.dur);
    const eased = t < 0.5 ? 2 * t * t : 1 - ((-2 * t + 2) ** 2) / 2;
    applyFrame(lerpFrame(focusAnim.from, focusAnim.to, eased));
    if (t >= 1) {
      applyFrame(focusAnim.to);
      focusAnim = null;
    }
  } else if (fly) {
    const t = Math.min(1, (now - fly.t0) / fly.dur);
    const eased = t < 0.5 ? 2 * t * t : 1 - ((-2 * t + 2) ** 2) / 2;
    visualCameraX = fly.from + (fly.to - fly.from) * eased;
    if (t >= 1) {
      const toCol = fly.toCol;
      fly = null;
      finishRound(toCol);
    }
  }
  if (state?.attack?.phase === 'rolling' && state.attack.rolls.every((roll) => now - roll.t0 >= 700)) {
    state.attack.phase = 'choose';
    markDirty();
  }
  if (state?.attack?.phase === 'choose' && state.attack.holding) {
    state.attack.holdMs = Math.min(SKIP_HOLD_MS, now - (state.attack.holdAt || now));
    const fill = focusNav.querySelector('.hold-skip__fill');
    if (fill) fill.style.width = `${((state.attack.holdMs / SKIP_HOLD_MS) * 100).toFixed(1)}%`;
    if (state.attack.holdMs >= SKIP_HOLD_MS) {
      state.attack.holding = false;
      skipAttack();
    }
  }
  if (state?.weapons?.glowUntil && now > state.weapons.glowUntil) {
    state.weapons.glowUntil = 0;
    markDirty();
  }
  syncCamera();
  stepStars();
  const time = now * 0.001;
  const delta = lastSpin ? Math.min(0.05, time - lastSpin) : 0;
  lastSpin = time;
  if (state) {
    let reveal = false;
    for (const rock of state.asteroids.values()) {
      if (rock.scannedAt != null && !rock.scanNoted && scanDone(rock)) {
        rock.scanNoted = true;
        reveal = true;
      }
    }
    if (reveal) markDirty();
    const { first, last } = columnWindow();
    for (const [key, mesh] of meshes) {
      const col = Number(key.split(',')[0]);
      mesh.visible = state.openKey ? key === state.openKey : col >= first && col <= last;
      const rock = state.asteroids.get(key);
      if (rock) syncRockPaint(mesh, rock);
      if (!reduceMotion && mesh.visible) mesh.rotateY(delta * (mesh.userData.spin || 0));
    }
  }
  if (view.cssW > 0) {
    const beltScale = beltFrame().scale || view.scale || 1;
    const unit = beltScale / Math.max(1, view.cssH);
    const cx = (camera.left + camera.right) / 2;
    const cy = (camera.top + camera.bottom) / 2;
    nebula.step(reduceMotion ? 0 : delta, view.cssW, view.cssH, cx * unit, cy * unit, view.scale / beltScale);
  }
  renderer.autoClear = false;
  renderer.clear();
  renderer.render(starScene, starCamera);
  renderer.clearDepth();
  renderer.render(nebula.scene, nebula.camera);
  renderer.clearDepth();
  renderer.render(scene, camera);
  renderer.autoClear = true;
  tickDigPop(now);
  drawOverlay();
  syncDropLine();
  syncHoverPower();
  if (handFan?.pull || performance.now() < handCollapseUntil) layoutHandFan();
  else syncHandTypeIcons();
  updateCrewSprites(now, delta);
  syncMapTip();
  stepDepart(now);
  if (dirty) {
    dirty = false;
    renderDom();
  }
}

preloadSprites();
warmNebulaShader();
setTimeout(warmBelt, 0);
requestAnimationFrame(frame);
