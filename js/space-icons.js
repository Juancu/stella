/**
 * Pixel icons from js/data/space-icons-v2.json (gems + crew type marks).
 * Pixel values: 0 = transparent; n >= 1 → palette[n - 1].
 */

import sheet from './data/space-icons-v2.json';

const GEM_SCALE = 2;
const TYPE_SCALE = 2;

const byName = Object.fromEntries((sheet.icons || []).map((icon) => [icon.name, icon]));

const cache = new Map();

function paintIcon(icon, scale) {
  const key = `${icon.name}@${scale}`;
  if (cache.has(key)) return cache.get(key);
  const w = sheet.width;
  const h = sheet.height;
  const canvas = document.createElement('canvas');
  canvas.width = w * scale;
  canvas.height = h * scale;
  const ctx = canvas.getContext('2d');
  const transparent = sheet.transparent ?? 0;
  for (let y = 0; y < h; y++) {
    const row = icon.pixels[y] || [];
    for (let x = 0; x < w; x++) {
      const cell = row[x] ?? 0;
      if (cell === transparent || cell < 1) continue;
      const color = icon.palette[cell - 1];
      if (!color) continue;
      ctx.fillStyle = color;
      ctx.fillRect(x * scale, y * scale, scale, scale);
    }
  }
  const url = canvas.toDataURL('image/png');
  cache.set(key, url);
  return url;
}

export function spaceIconUrl(name, scale = 1) {
  const icon = byName[name];
  if (!icon) return '';
  return paintIcon(icon, scale);
}

export function gemIconUrl(mineralName) {
  return spaceIconUrl(mineralName, GEM_SCALE);
}

export function typeIconUrl(typeName) {
  return spaceIconUrl(typeName, TYPE_SCALE);
}

export function gemIconHtml(mineralName, extraClass = '') {
  const src = gemIconUrl(mineralName);
  if (!src) return '';
  const cls = extraClass ? ` class="${extraClass}"` : '';
  return `<img${cls} src="${src}" width="${sheet.width * GEM_SCALE}" height="${sheet.height * GEM_SCALE}" alt="" draggable="false">`;
}

export function typeIconsHtml(types) {
  const list = (types || []).filter((name) => byName[name]);
  if (!list.length) return '';
  const size = sheet.width * TYPE_SCALE;
  return list.map((name) => {
    const src = typeIconUrl(name);
    return `<img src="${src}" width="${size}" height="${size}" alt="${name}" title="${name}" draggable="false">`;
  }).join('');
}

/** Layout markers inside the card banner — real icons are drawn outside the rotated card. */
export function typeSlotsHtml(types) {
  const list = (types || []).filter((name) => byName[name]);
  if (!list.length) return '';
  return list.map((name) => (
    `<span class="dossier__type-slot" data-type="${name}"></span>`
  )).join('');
}

export const TYPE_ICON_PX = sheet.width * TYPE_SCALE;

export const CREW_TYPE_NAMES = ['Tech', 'Recon', 'Med', 'Cargo', 'Conn', 'Blaster'];
export const GEM_ICON_NAMES = ['Emerald', 'Ruby', 'Topaz', 'Quartz', 'Amethyst', 'Sapphire'];
