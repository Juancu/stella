/**
 * One asteroid mesh from the lab parameters.
 * Field rules (stretch, spin, tilt, mineral halves, crystal color) are applied by the caller.
 * Numbers in FIELD_PARAMS match field.html's game-look.
 */

import * as THREE from 'three';
import { mergeVertices } from '../vendor/three/examples/jsm/utils/BufferGeometryUtils.js';
import { createNoise3D } from '../vendor/simplex-noise.js';

export const ENABLE_BLACK = false;

export const MINERALS = [
  { id: 'white', name: 'Quartz', hex: '#fff4cc' },
  { id: 'black', name: 'Black', hex: '#28034f' },
  { id: 'green', name: 'Emerald', hex: '#006b12' },
  { id: 'blue', name: 'Sapphire', hex: '#146aff' },
  { id: 'red', name: 'Ruby', hex: '#ff2424' },
  { id: 'purple', name: 'Amethyst', hex: '#a061ff' },
  { id: 'orange', name: 'Topaz', hex: '#c77e00' },
];

export function activeMinerals() {
  return ENABLE_BLACK ? MINERALS : MINERALS.filter((mineral) => mineral.id !== 'black');
}

export const FIELD_PARAMS = {
  detail: 48,
  radius: 1.5,
  stretchX: 1.16,
  stretchY: 1.02,
  stretchZ: 1.14,
  largeAmp: 0.07,
  largeFreq: 1.1,
  mediumAmp: 0.035,
  mediumFreq: 3,
  fineAmp: 0.004,
  fineFreq: 20,
  octaves: 3,
  persistence: 0.43,
  lacunarity: 2.05,
  craterCount: 22,
  craterSizeMin: 0.265,
  craterSizeMax: 0.565,
  craterDepthMin: 0.04,
  craterDepthMax: 0.105,
  rimStrength: 0.28,
  rimWidth: 0.18,
  craterReach: 1.4,
  bowlPower: 1.3,
  colorWaves: 3,
  colorWaveAmp: 0.22,
  colorFreq: 23,
  colorVariation: 0,
  shapeTint: 0.24,
  baseShade: 0.3,
  valleyDark: 0.8,
  cavity: 0.43,
  roughness: 0.55,
  metalness: 0.12,
  sunIntensity: 4.85,
  sunColor: '#ffffff',
  fillIntensity: 0.22,
  fillColor: '#828282',
  rimIntensity: 1.15,
  rimColor: '#b7c4ff',
  exposure: 1.08,
  filmic: true,
  crystalCount: 6,
  crystalSize: 0.18,
  crystalLength: 4.3,
  crystalPoints: 5,
  crystalTransparency: 0.42,
  crystalColor: '#d4ff00',
  crystalRoughness: 0,
  crystalTilt: 0.51,
  crystalEmbed: 0.33,
  crystalSpread: 0.35,
  crystalHue: 0,
};

export function createRand(seed) {
  let a = seed >>> 0;
  return function rand() {
    a |= 0;
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Up to ±20% stretch on each axis, same recipe as the field. */
export function variedStretch(seed, params = FIELD_PARAMS) {
  const rand = createRand(seed ^ 0x6d2b79f5);
  const vary = () => 1 + (rand() * 2 - 1) * 0.2;
  return {
    x: params.stretchX * vary(),
    y: params.stretchY * vary(),
    z: params.stretchZ * vary(),
  };
}

/** Per-rock spin, tilt, and phase. Spin direction flips with the seed. */
export function variedMotion(seed) {
  const rand = createRand(seed ^ 0xa24baed5);
  const base = 0.21 * 1.2 * 1.15;
  const speed = base * (1 + (rand() * 2 - 1) * 0.2);
  return {
    spin: speed * (rand() < 0.5 ? -1 : 1),
    tilt: rand() * 0.4 * (Math.PI / 2),
    heading: rand() * Math.PI * 2,
    phase: rand() * Math.PI * 2,
  };
}

function luma(color) {
  return 0.2126 * color.r + 0.7152 * color.g + 0.0722 * color.b;
}

/** Paint the facing half with `topHex` and the far half with `bottomHex`. */
export function paintSides(mesh, topHex, bottomHex = topHex) {
  const top = new THREE.Color(topHex);
  const bottom = new THREE.Color(bottomHex);
  const shades = mesh.userData.shades;
  const halves = mesh.userData.halves;
  const colors = mesh.geometry.attributes.color;
  const color = new THREE.Color();
  for (let i = 0; i < shades.length; i++) {
    const gain = THREE.MathUtils.clamp(0.55 + shades[i], 0.25, 1.35);
    color.copy(halves[i] ? top : bottom).multiplyScalar(gain);
    colors.setXYZ(i, color.r, color.g, color.b);
  }
  colors.needsUpdate = true;
}

/**
 * Paint mineral halves. One color covers the rock. Two colors put the
 * lighter mineral on top and the darker one below the wavy seam.
 */
export function paintMesh(mesh, hexA, hexB = hexA) {
  const a = new THREE.Color(hexA);
  const b = new THREE.Color(hexB);
  const dark = luma(a) <= luma(b) ? a : b;
  const light = dark === a ? b : a;
  const shades = mesh.userData.shades;
  const halves = mesh.userData.halves;
  const colors = mesh.geometry.attributes.color;
  const color = new THREE.Color();
  for (let i = 0; i < shades.length; i++) {
    const gain = THREE.MathUtils.clamp(0.55 + shades[i], 0.25, 1.35);
    color.copy(halves[i] ? light : dark).multiplyScalar(gain);
    colors.setXYZ(i, color.r, color.g, color.b);
  }
  colors.needsUpdate = true;
}

export function disposeAsteroid(mesh) {
  const geometries = new Set();
  mesh.traverse((obj) => {
    if (!obj.isMesh || !obj.userData.isCrystal) return;
    if (obj.material) obj.material.dispose();
    if (obj.geometry && !geometries.has(obj.geometry)) {
      geometries.add(obj.geometry);
      obj.geometry.dispose();
    }
  });
  if (mesh.geometry) mesh.geometry.dispose();
}

/**
 * Build one rock. `options.stretch`, `crystalColor`, `crystalCount`,
 * `detail`, and `fitRadius` override the parameter block for this mesh only.
 */
export function createAsteroid(params, seed, material, options = {}) {
  const p = {
    ...params,
    crystalColor: options.crystalColor ?? params.crystalColor,
    crystalCount: options.crystalCount ?? params.crystalCount,
    detail: options.detail ?? params.detail ?? 48,
  };
  const stretch = options.stretch || {
    x: p.stretchX,
    y: p.stretchY,
    z: p.stretchZ,
  };
  const colorWaves = p.colorWaves ?? 3;
  const colorWaveAmp = p.colorWaveAmp ?? 0.22;

  function fbm(noise3D, x, y, z) {
    let value = 0;
    let amplitude = 1;
    let frequency = 1;
    let total = 0;
    const octaves = Math.max(1, Math.min(8, p.octaves | 0));
    for (let i = 0; i < octaves; i++) {
      value += noise3D(x * frequency, y * frequency, z * frequency) * amplitude;
      total += amplitude;
      amplitude *= p.persistence;
      frequency *= p.lacunarity;
    }
    return total > 0 ? value / total : 0;
  }

  function makeCraters(rand) {
    const count = Math.max(0, Math.min(80, p.craterCount | 0));
    const sizeLo = Math.min(p.craterSizeMin, p.craterSizeMax);
    const sizeHi = Math.max(p.craterSizeMin, p.craterSizeMax);
    const depthLo = Math.min(p.craterDepthMin, p.craterDepthMax);
    const depthHi = Math.max(p.craterDepthMin, p.craterDepthMax);
    const craters = new Array(count);
    for (let i = 0; i < count; i++) {
      const z = rand() * 2 - 1;
      const angle = rand() * Math.PI * 2;
      const ring = Math.sqrt(Math.max(0, 1 - z * z));
      craters[i] = {
        x: ring * Math.cos(angle),
        y: ring * Math.sin(angle),
        z,
        size: Math.max(0.001, sizeLo + rand() * (sizeHi - sizeLo)),
        depth: depthLo + rand() * (depthHi - depthLo),
      };
    }
    return craters;
  }

  function craterDisplacement(x, y, z, craters) {
    let displacement = 0;
    const rimWidth = Math.max(0.001, p.rimWidth);
    for (let i = 0; i < craters.length; i++) {
      const crater = craters[i];
      const dx = x - crater.x;
      const dy = y - crater.y;
      const dz = z - crater.z;
      const t = Math.sqrt(dx * dx + dy * dy + dz * dz) / crater.size;
      if (t < p.craterReach) {
        const bowl = -Math.pow(Math.max(0, 1 - t * t), p.bowlPower);
        const edge = (t - 1) / rimWidth;
        const rim = Math.exp(-(edge * edge)) * p.rimStrength;
        displacement += crater.depth * (bowl + rim);
      }
    }
    return displacement;
  }

  function shiftedCrystalColor(hueOffset) {
    const color = new THREE.Color(p.crystalColor);
    const hsl = { h: 0, s: 0, l: 0 };
    color.getHSL(hsl);
    let hue = hsl.h + hueOffset;
    hue -= Math.floor(hue);
    color.setHSL(hue, hsl.s, hsl.l);
    return color;
  }

  function createCrystalGeometry(points, embed) {
    const sides = Math.max(3, Math.min(8, points | 0));
    const positions = [];
    const indices = [];
    const yBuried = -Math.max(0, embed);
    const yShoulder = 0.58;
    const yTip = 1;
    const shoulderRadius = 0.7;

    positions.push(0, yBuried, 0);
    for (let i = 0; i < sides; i++) {
      const angle = (i / sides) * Math.PI * 2;
      positions.push(Math.cos(angle), 0, Math.sin(angle));
    }
    for (let i = 0; i < sides; i++) {
      const angle = (i / sides) * Math.PI * 2;
      positions.push(Math.cos(angle) * shoulderRadius, yShoulder, Math.sin(angle) * shoulderRadius);
    }
    positions.push(0, yTip, 0);

    const base = 1;
    const shoulder = 1 + sides;
    const tip = 1 + sides * 2;
    for (let i = 0; i < sides; i++) {
      const next = (i + 1) % sides;
      indices.push(0, base + next, base + i);
      indices.push(base + i, shoulder + i, base + next);
      indices.push(base + next, shoulder + i, shoulder + next);
      indices.push(tip, shoulder + next, shoulder + i);
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    return geometry;
  }

  function crystalRankScale(index) {
    if (index <= 0) return 1;
    if (index === 1) return 0.64;
    if (index === 2) return 0.5;
    return Math.max(0.22, 0.38 * Math.pow(0.9, index - 3));
  }

  function attachCrystals(mesh) {
    const count = Math.max(0, Math.min(40, p.crystalCount | 0));
    if (count === 0) return;

    const rand = createRand((mesh.userData.crystalSeed ?? 0) ^ 0x51a7c0de);
    const position = mesh.geometry.attributes.position;
    const normalAttr = mesh.geometry.attributes.normal;
    const up = new THREE.Vector3(0, 1, 0);
    const point = new THREE.Vector3();
    const normal = new THREE.Vector3();
    const direction = new THREE.Vector3();
    const mains = [];
    const minDot = Math.cos(Math.min(1.05, 0.22 + p.crystalSize * 0.5));
    let guard = 0;

    while (mains.length < count && guard < count * 40) {
      guard += 1;
      const index = Math.floor(rand() * position.count);
      point.fromBufferAttribute(position, index);
      direction.copy(point).normalize();
      const crowded = mains.some((spot) => spot.direction.dot(direction) > minDot);
      if (crowded && guard < count * 28) continue;
      normal.fromBufferAttribute(normalAttr, index).normalize();
      if (normal.lengthSq() < 1e-8) normal.copy(direction);
      mains.push({
        point: point.clone(),
        normal: normal.clone(),
        direction: direction.clone(),
      });
    }

    const geometry = createCrystalGeometry(p.crystalPoints, p.crystalEmbed);
    const root = new THREE.Group();
    root.name = 'crystals';
    const spread = Math.min(1, Math.max(0, p.crystalSpread));
    const local = new THREE.Vector3();
    const tiltAxis = new THREE.Vector3();
    const slots = [0, 3, 1, 5, 2, 4, 6];

    function addCrystal(parent, rankScale, tilt, axis) {
      const jitter = 1 + (rand() * 2 - 1) * spread * 0.16;
      const scale = Math.max(0.1, rankScale * jitter);
      const width = Math.max(0.02, p.crystalSize * scale);
      const length = Math.max(width * 0.45, p.crystalSize * p.crystalLength * scale);
      const hue = (rand() * 2 - 1) * p.crystalHue;
      const color = shiftedCrystalColor(hue);
      const crystalMaterial = new THREE.MeshPhysicalMaterial({
        color,
        roughness: p.crystalRoughness,
        metalness: 0,
        transmission: p.crystalTransparency,
        thickness: length * 0.45,
        ior: 1.55,
        attenuationColor: color,
        attenuationDistance: Math.max(0.08, length * 0.9),
        transparent: true,
        opacity: THREE.MathUtils.lerp(1, 0.62, p.crystalTransparency),
        flatShading: true,
      });
      const crystal = new THREE.Mesh(geometry, crystalMaterial);
      crystal.userData.isCrystal = true;
      crystal.userData.hue = hue;
      crystal.userData.length = length;
      crystal.position.copy(local);
      crystal.scale.set(width, length, width);
      if (tilt > 0) crystal.rotateOnAxis(axis, tilt);
      crystal.rotateY(rand() * Math.PI * 2);
      parent.add(crystal);
      return width;
    }

    for (const spot of mains) {
      const bunch = new THREE.Group();
      bunch.position.copy(spot.point);
      bunch.quaternion.setFromUnitVectors(up, spot.normal);
      bunch.rotateY(rand() * Math.PI * 2);
      local.set(0, 0, 0);
      const mainWidth = addCrystal(bunch, 1, 0, tiltAxis);

      for (let n = 0; n < 7; n++) {
        const rank = crystalRankScale(n + 1);
        const phi = (slots[n] / 7) * Math.PI * 2 + (rand() - 0.5) * 0.2;
        const widthGuess = p.crystalSize * rank;
        const dist = (mainWidth + widthGuess) * 0.8;
        local.set(Math.cos(phi) * dist, -widthGuess * 0.12, Math.sin(phi) * dist);
        tiltAxis.set(Math.sin(phi), 0, -Math.cos(phi));
        const lean = p.crystalTilt * (0.82 + rand() * 0.28);
        addCrystal(bunch, rank, lean, tiltAxis);
      }

      root.add(bunch);
    }

    mesh.add(root);
  }

  const rand = createRand(seed >>> 0);
  const noise3D = createNoise3D(rand);
  const craters = makeCraters(rand);
  const source = new THREE.IcosahedronGeometry(p.radius, p.detail | 0);
  source.deleteAttribute('normal');
  source.deleteAttribute('uv');
  const geometry = mergeVertices(source, 1e-4);
  source.dispose();

  const positions = geometry.attributes.position;
  const count = positions.count;
  const shades = new Float32Array(count);
  const halves = new Uint8Array(count);
  const direction = new THREE.Vector3();

  for (let i = 0; i < count; i++) {
    direction.fromBufferAttribute(positions, i).normalize();
    const x = direction.x;
    const y = direction.y;
    const z = direction.z;
    const large = noise3D(x * p.largeFreq, y * p.largeFreq, z * p.largeFreq) * p.largeAmp;
    const medium = fbm(noise3D, x * p.mediumFreq, y * p.mediumFreq, z * p.mediumFreq) * p.mediumAmp;
    const fine = noise3D(x * p.fineFreq, y * p.fineFreq, z * p.fineFreq) * p.fineAmp;
    const crater = craterDisplacement(x, y, z, craters);
    const displacement = large + medium + fine + crater;
    const finalRadius = p.radius * (1 + displacement);
    positions.setXYZ(
      i,
      x * finalRadius * stretch.x,
      y * finalRadius * stretch.y,
      z * finalRadius * stretch.z
    );

    const seam = Math.sin(Math.atan2(z, x) * colorWaves) * colorWaveAmp;
    halves[i] = y >= seam ? 1 : 0;

    const variation = fbm(noise3D, x * p.colorFreq, y * p.colorFreq, z * p.colorFreq);
    let shade = THREE.MathUtils.clamp(
      p.baseShade + variation * p.colorVariation + large * p.shapeTint,
      0,
      1
    );
    shade = THREE.MathUtils.clamp(
      shade - Math.max(0, -crater) * p.valleyDark + Math.max(0, crater) * p.valleyDark * 0.4,
      0,
      1
    );
    shades[i] = shade;
  }

  positions.needsUpdate = true;
  geometry.boundingSphere = null;
  geometry.computeVertexNormals();

  const normals = geometry.attributes.normal;
  const radial = new THREE.Vector3();
  const normal = new THREE.Vector3();
  for (let i = 0; i < count; i++) {
    if (p.cavity > 0) {
      radial.fromBufferAttribute(positions, i).normalize();
      normal.fromBufferAttribute(normals, i);
      const facing = THREE.MathUtils.clamp(radial.dot(normal), 0, 1);
      const ao = facing ** 2.4;
      shades[i] *= 1 - p.cavity * (1 - ao);
    }
    shades[i] = THREE.MathUtils.clamp(shades[i], 0, 1);
  }

  geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
  geometry.computeBoundingSphere();

  const mesh = new THREE.Mesh(geometry, material);
  mesh.userData.shades = shades;
  mesh.userData.halves = halves;
  mesh.userData.crystalSeed = seed >>> 0;
  attachCrystals(mesh);

  if (options.fitRadius) {
    const radius = Math.max(0.001, geometry.boundingSphere.radius);
    mesh.scale.setScalar(options.fitRadius / radius);
  }

  return mesh;
}
