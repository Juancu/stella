/**
 * Dig-reward pebble burst drawn over the rock deck.
 */

import pebbleBank from '../pebbles.json';

const PEBBLE_MOVE = 1000;
const PEBBLE_FADE = 280;
const PEBBLE_STONES = pebbleBank.stones;
const PEBBLE_STONE = pebbleBank.palette.stone;
const PEBBLE_LIGHT = pebbleBank.palette.light;
const PEBBLE_SHADOW = pebbleBank.palette.shadow;
const PEBBLE_HIGHLIGHT = pebbleBank.parameters.highlight / 100;
const PEBBLE_SHADOW_DEPTH = pebbleBank.parameters.shadowDepth / 100;

function pebbleHex(hex, alpha) {
  const n = parseInt(String(hex).slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
}

function mixHex(a, b, t) {
  const pa = parseInt(a.slice(1), 16);
  const pb = parseInt(b.slice(1), 16);
  const channel = (shift) => Math.round((((pa >> shift) & 255) * (1 - t)) + (((pb >> shift) & 255) * t)).toString(16).padStart(2, '0');
  return `#${channel(16)}${channel(8)}${channel(0)}`;
}

function tracePebble(ctx, pts, round) {
  if (!pts.length) return;
  ctx.beginPath();
  const t = round * 0.48;
  for (let i = 0; i < pts.length; i += 1) {
    const prev = pts[(i + pts.length - 1) % pts.length];
    const cur = pts[i];
    const next = pts[(i + 1) % pts.length];
    const sx = cur.x + (prev.x - cur.x) * t;
    const sy = cur.y + (prev.y - cur.y) * t;
    const ex = cur.x + (next.x - cur.x) * t;
    const ey = cur.y + (next.y - cur.y) * t;
    if (i === 0) ctx.moveTo(sx, sy);
    else ctx.lineTo(sx, sy);
    ctx.quadraticCurveTo(cur.x, cur.y, ex, ey);
  }
  ctx.closePath();
}

function drawPebble(ctx, pebble, alpha) {
  const stone = pebble.stone;
  const r = stone.r;
  ctx.save();
  ctx.translate(pebble.x, pebble.y);
  ctx.rotate(pebble.angle);
  ctx.scale(pebble.scale, pebble.scale);
  ctx.globalAlpha = alpha;
  ctx.save();
  ctx.translate(0, r * 0.12);
  tracePebble(ctx, stone.points, stone.round);
  ctx.fillStyle = pebbleHex(PEBBLE_SHADOW, 0.15 + PEBBLE_SHADOW_DEPTH * 0.4);
  ctx.fill();
  ctx.restore();
  tracePebble(ctx, stone.points, stone.round);
  ctx.fillStyle = PEBBLE_STONE;
  ctx.fill();
  ctx.save();
  tracePebble(ctx, stone.points, stone.round);
  ctx.clip();
  const grad = ctx.createLinearGradient(-r, -r, r, r);
  grad.addColorStop(0, mixHex(PEBBLE_STONE, PEBBLE_LIGHT, 0.48));
  grad.addColorStop(0.53, PEBBLE_STONE);
  grad.addColorStop(1, mixHex(PEBBLE_STONE, PEBBLE_SHADOW, 0.75 * PEBBLE_SHADOW_DEPTH));
  ctx.fillStyle = grad;
  ctx.fillRect(-r * 1.4, -r * 1.4, r * 2.8, r * 2.8);
  for (const facet of stone.facets) {
    const fx = Math.cos(facet.a) * facet.d * r;
    const fy = Math.sin(facet.a) * facet.d * r;
    ctx.beginPath();
    for (let i = 0; i < 4; i += 1) {
      const a = facet.a + i * Math.PI / 2;
      ctx.lineTo(fx + Math.cos(a) * facet.scale * r, fy + Math.sin(a) * facet.scale * r);
    }
    ctx.closePath();
    ctx.fillStyle = pebbleHex(facet.bright ? PEBBLE_LIGHT : PEBBLE_SHADOW, (facet.bright ? 0.13 : 0.18) * PEBBLE_HIGHLIGHT);
    ctx.fill();
  }
  ctx.save();
  ctx.translate(stone.highlightX * r - r * 0.22, stone.highlightY * r - r * 0.15);
  ctx.rotate(-0.45);
  ctx.scale(1, 0.46);
  ctx.beginPath();
  ctx.ellipse(0, 0, r * 0.45, r * 0.3, 0, 0, Math.PI * 2);
  ctx.fillStyle = pebbleHex(PEBBLE_LIGHT, PEBBLE_HIGHLIGHT * 0.65);
  ctx.fill();
  ctx.restore();
  ctx.restore();
  ctx.restore();
}

export function createPebbleFx({ reduceMotion, viewEl }) {
  let digPebbles = [];
  let pebbleClock = 0;

  function spawn(count) {
    if (reduceMotion) return;
    const card = document.getElementById('rockDeckCard');
    if (!card || !PEBBLE_STONES.length) return;
    const viewRect = viewEl.getBoundingClientRect();
    const rect = card.getBoundingClientRect();
    const originX = rect.left - viewRect.left + rect.width / 2;
    const originY = rect.top - viewRect.top + rect.height / 2;
    for (let i = 0; i < count; i += 1) {
      const stone = PEBBLE_STONES[Math.floor(Math.random() * PEBBLE_STONES.length)];
      const ang = Math.random() * Math.PI * 2;
      const speed = 70 + Math.random() * 90;
      digPebbles.push({
        stone,
        x: originX,
        y: originY,
        vx: Math.cos(ang) * speed,
        vy: Math.sin(ang) * speed,
        born: performance.now(),
        angle: stone.angle,
        spin: (Math.random() - 0.5) * 5,
        scale: 0.46 + Math.random() * 0.22,
      });
    }
  }

  function clear() {
    digPebbles = [];
    const canvas = document.getElementById('rockPebbles');
    if (canvas) canvas.hidden = true;
  }

  function paint(now) {
    const canvas = document.getElementById('rockPebbles');
    if (!canvas) return;
    if (!digPebbles.length) {
      canvas.hidden = true;
      pebbleClock = now;
      return;
    }
    canvas.hidden = false;
    const rect = viewEl.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(1, Math.round(rect.width));
    const h = Math.max(1, Math.round(rect.height));
    const bw = Math.round(w * dpr);
    const bh = Math.round(h * dpr);
    if (canvas.width !== bw || canvas.height !== bh) {
      canvas.width = bw;
      canvas.height = bh;
    }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const dt = pebbleClock ? Math.min(0.05, (now - pebbleClock) / 1000) : 0;
    pebbleClock = now;
    const life = PEBBLE_MOVE + PEBBLE_FADE;
    const alive = [];
    for (const pebble of digPebbles) {
      const age = now - pebble.born;
      if (age >= life) continue;
      pebble.vy += 240 * dt;
      pebble.x += pebble.vx * dt;
      pebble.y += pebble.vy * dt;
      pebble.angle += pebble.spin * dt;
      const fade = age < PEBBLE_MOVE ? 1 : (life - age) / PEBBLE_FADE;
      drawPebble(ctx, pebble, fade);
      alive.push(pebble);
    }
    digPebbles = alive;
  }

  return { spawn, clear, paint };
}
