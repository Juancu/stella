/**
 * Shared game UI constants: crew colors, sprite layout, dice patterns.
 */

export const DEBUG = true;
export const MAX_ENERGY = 5;
export const HAND_MAX = 7;
export const CARGO_SLOTS = 9;

export const RARITIES = [
  { id: 'quartz', name: 'Quartz', color: '#f0f8ff' },
  { id: 'emerald', name: 'Emerald', color: '#50c878' },
  { id: 'sapphire', name: 'Sapphire', color: '#0f52ba' },
  { id: 'amethyst', name: 'Amethyst', color: '#9966cc' },
  { id: 'topaz', name: 'Topaz', color: '#ffd700' },
  { id: 'ruby', name: 'Ruby', color: '#dc143c' },
  { id: 'diamond', name: 'Diamond', color: '#b9fff8' },
  { id: 'dark', name: 'Dark Matter', color: '#2a0845', ui: '#8d74b8' },
];

export const CRYSTAL_COUNTS = [4, 5, 6, 7, 8, 9, 10, 12];

export const CREW = {
  blue: { label: 'Blue', hex: '#3c7dff', ink: '#f4f7ff' },
  white: { label: 'White', hex: '#f3efe4', ink: '#221c14' },
  red: { label: 'Red', hex: '#e23d3d', ink: '#fff6f6' },
  green: { label: 'Green', hex: '#2fa84f', ink: '#f3fff6' },
  black: { label: 'Black', hex: '#2a2e3a', ink: '#f3f4f8' },
};

export const CARD_INK = {
  blue: { accent: '#258de0', light: '#83d9ff', dark: '#122b52' },
  red: { accent: '#e83d37', light: '#ff9a61', dark: '#46151c' },
  green: { accent: '#38a96b', light: '#b1ed8a', dark: '#133b2c' },
  white: { accent: '#bfc9df', light: '#ffffff', dark: '#454d66' },
  black: { accent: '#626778', light: '#a8a9b9', dark: '#171923' },
};

export const BODY_SRC = {
  blue: 'img/bBlue.png',
  white: 'img/bWhite.png',
  red: 'img/bRed.png',
  green: 'img/bGreen.png',
  black: 'img/b0.png',
};

export const SPRITE_W = 293;
export const SPRITE_H = 327;
export const GRAB_X = 130;
export const GRAB_Y = 50;
export const AXIS_X = 130;
export const AXIS_Y = 120;
export const HEAD_TOP = 16;
export const BLINK_EVERY = 3200;
export const BLINK_HOLD = 140;
export const BODY_MAX_TILT = (15 * Math.PI) / 180;
export const BODY_SPRING = 60;
export const BODY_DAMPING = 7;
export const BODY_SWAY = 0.00115;

export const HELMET = {
  x: -2,
  y: -37,
  z: -41,
  scaleX: 1.45,
  scaleY: 1.24,
  scaleZ: 0.68,
  opacityBack: 0.56,
  opacityFront: 0.09,
  color: '#003666',
};

export const PATTERN_HINT = {
  low: 'Two dice showing 1 or 2.',
  mid: 'Two dice showing 3 or 4.',
  high: 'Two dice showing 5 or 6.',
  lowmid: 'One die showing 1–2, then one showing 3–4.',
  lowhigh: 'One die showing 1–2, then one showing 5–6.',
  lowmidhigh: 'One die in 1–2, then 3–4, then 5–6.',
  odd: 'Two dice showing an odd number.',
  exact: 'Dice showing those exact numbers, in order.',
  pair: 'A pair: two dice with the same number.',
  straight: 'Two dice with consecutive numbers.',
  counter: 'Any dice. The number counts down, and it can go over. At 0 the crew activates.',
  triple: 'Three dice showing the same number.',
};

export const SLOT_LABELS = {
  low: ['Low', 'Low'],
  mid: ['Mid', 'Mid'],
  high: ['High', 'High'],
  lowmid: ['Low', 'Mid'],
  lowhigh: ['Low', 'High'],
  lowmidhigh: ['Low', 'Mid', 'High'],
  odd: ['Odd', 'Odd'],
  pair: ['X', 'X'],
  straight: ['X', 'X+1', 'X+2'],
  triple: ['X', 'X', 'X'],
};

export const PIP_CELLS = {
  1: [4],
  2: [0, 8],
  3: [0, 4, 8],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8],
};
