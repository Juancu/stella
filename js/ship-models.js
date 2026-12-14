/**
 * Flat-shaded raider and missile meshes from labs/asteroid-raiders and labs/missile-bay.
 * Missiles: model order basic (0), Zapper (1), Bomber (2), Piercer (3).
 * Casings render with a brownish-gray accent before an ore type is chosen.
 */

import * as THREE from 'three';

const P = Math.PI;
const DARK = 0x20283b;
const MID = 0x515d71;
const WHITE = 0xf4ecdc;
const LIGHT = 0x4dfaff;
const GLASS = 0x075077;
const CASING_GRAY = 0x7a7064;

export const RAIDER_COLORS = [
  0xf43423, 0xffae03, 0x00bdb8, 0x8552ff, 0x307aff,
  0xff5821, 0xe9b63b, 0x91cf19, 0xe73470, 0xbc1733,
];

/** Game-palette missile accents: basic, Zapper, Bomber, Piercer. */
export const MISSILE_ACCENTS = [0xe4c48a, 0xff5a5a, 0xc77e00, 0x7ef0ff];
export const MISSILE_GLOWS = [0xffe0a8, 0xff8255, 0xffcc42, 0x63ffff];

function both(fn) {
  [-1, 1].forEach(fn);
}

function makeHelpers(group, accent) {
  function add(geo, color, x = 0, y = 0, z = 0) {
    const mesh = new THREE.Mesh(
      geo,
      new THREE.MeshStandardMaterial({
        color,
        metalness: 0.16,
        roughness: color === GLASS ? 0.2 : 0.57,
        flatShading: true,
        emissive: color,
        emissiveIntensity: color === LIGHT ? 1 : color === GLASS ? 0.32 : 0.045,
      }),
    );
    mesh.position.set(x, y, z);
    group.add(mesh);
    return mesh;
  }
  function block(color, x, y, z, a, b, h) {
    return add(new THREE.BoxGeometry(a, b, h), color, x, y, z);
  }
  function tube(color, x, y, z, r, h, r2 = r) {
    return add(new THREE.CylinderGeometry(r, r2, h, 10).rotateX(P / 2), color, x, y, z);
  }
  function hull(color, x, y, z, a, b, h, front = 0.43, rear = 0.8) {
    const points = [];
    const indices = [];
    for (const [j, width, height, offset] of [[-0.5, rear, 0.78, 0], [-0.24, 1, 1, 0], [0.5, front, 0.5, -0.13]]) {
      for (const [u, v] of [[1, 0.45], [0.65, 1], [-0.65, 1], [-1, 0.45], [-1, -0.55], [-0.6, -1], [0.6, -1], [1, -0.55]]) {
        points.push(u * width * a / 2, (v * height / 2 + offset) * b, j * h);
      }
    }
    for (let j = 0; j < 16; j++) {
      const n = j % 8 === 7 ? j - 7 : j + 1;
      indices.push(j, n, n + 8, j, n + 8, j + 8);
    }
    for (let j = 1; j < 7; j++) indices.push(0, j + 1, j, 16, j + 16, j + 17);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return add(geo, color, x, y, z);
  }
  function plate(color, s, path, y = 0, h = 0.14) {
    const shape = new THREE.Shape(path.map(([x, z]) => new THREE.Vector2(x * s, -z)));
    return add(
      new THREE.ExtrudeGeometry(shape, { depth: h, bevelSegments: 1, bevelThickness: 0.025, bevelSize: 0.03 }).rotateX(-P / 2),
      color,
      0,
      y - h / 2,
      0,
    );
  }
  function jet(x, y, z, r) {
    tube(DARK, x, y, z, r, r * 2);
    tube(MID, x, y, z - r * 0.66, r * 1.07, r * 0.35);
    tube(LIGHT, x, y, z - r, r * 0.8, 0.08);
    tube(DARK, x, y, z - r - 0.06, r * 0.94, 0.1);
    tube(LIGHT, x, y, z - r - 0.12, r * 0.68, 0.04);
  }
  function bridge(z = 0, y = 0.34, a = 0.62, x = 0) {
    hull(DARK, x, y, z, a, 0.43, 1.14, 0.54);
    hull(GLASS, x, y + 0.075, z + 0.03, a * 0.84, 0.44, 0.93, 0.48);
    hull(LIGHT, x - 0.085 * a, y + 0.287, z - 0.13, a * 0.38, 0.028, 0.24, 0.55);
  }
  function fin(x, z, y = 0.18, h = 0.68) {
    const f = hull(accent, x, y + h * 0.32, z, 0.11, h, 0.85, 0.9, 0.8);
    f.rotation.x = 0.54;
    f.rotation.z = -Math.sign(x) * 0.23;
  }
  function stripes(x, y, z, color = WHITE) {
    for (let j = 0; j < 2; j++) block(color, x, y, z + j * 0.17, 0.29, 0.035, 0.08).rotation.y = 0.3;
  }
  return { add, block, tube, hull, plate, jet, bridge, fin, stripes };
}

function normalizeRoot(group) {
  const bounds = new THREE.Box3().setFromObject(group);
  const size = bounds.getSize(new THREE.Vector3());
  group.position.copy(bounds.getCenter(new THREE.Vector3())).negate();
  const root = new THREE.Group();
  root.add(group);
  root.scale.setScalar(2 / Math.max(size.x, size.y, size.z));
  return root;
}

/** Raider model index 0–9 from labs/asteroid-raiders.html. */
export function createRaiderModel(index = 0) {
  const i = ((index % 10) + 10) % 10;
  const g = new THREE.Group();
  const c = RAIDER_COLORS[i];
  const { block, tube, hull, plate, jet, bridge, fin, stripes } = makeHelpers(g, c);
  switch (i) {
    case 0:
      hull(c, 0, 0, 0.14, 0.99, 0.72, 3.7, 0.15); bridge(0.19); jet(0, 0, -1.42, 0.41);
      both((s) => {
        plate(c, s, [[0.29, 1], [2, -1.1], [1.98, -1.46], [0.26, -0.92]]);
        plate(WHITE, s, [[1.26, -0.24], [1.46, -0.49], [1.46, -1.24], [1.26, -1.17]], 0.105, 0.04);
        hull(DARK, s * 0.69, 0.09, -0.54, 0.47, 0.49, 1.65); jet(s * 0.69, 0.09, -1.18, 0.245);
        fin(s * 0.69, -0.91, 0.31); tube(MID, s * 1.93, 0, -0.92, 0.105, 1.19);
      });
      break;
    case 1:
      hull(DARK, 0, 0, -0.46, 1.42, 0.9, 2.3, 0.8); bridge(-0.42, 0.43, 0.83); block(MID, 0, 0, 0.29, 2.76, 0.39, 0.76);
      both((s) => {
        jet(s * 0.48, 0, -1.36, 0.4); hull(c, s * 1.07, 0, 0.36, 0.83, 0.91, 2.75, 0.93);
        block(DARK, s * 1.07, 0, 1.58, 0.86, 0.69, 0.46); block(c, s * 1.07, 0, 1.84, 0.93, 0.85, 0.25);
        stripes(s * 1.07, 0.46, -0.45, DARK); block(MID, s * 0.92, 0.07, -0.78, 0.48, 0.55, 0.55);
      });
      break;
    case 2:
      hull(WHITE, 0, 0, 0.28, 0.76, 0.59, 4.3, 0.08); bridge(-0.1, 0.27, 0.5);
      both((s) => {
        plate(DARK, s, [[0.17, 0.91], [1.22, -1.55], [0.18, -1.04]]);
        hull(c, 0.69 * s, 0.04, -0.73, 0.55, 0.58, 2.67, 0.15); jet(0.69 * s, 0.04, -1.84, 0.29);
        fin(0.69 * s, -1.24, 0.27, 0.83); plate(c, s, [[0.11, 1.5], [0.77, 0.93], [0.12, 1.04]]);
      });
      break;
    case 3:
      both((s) => {
        plate(DARK, s, [[0, 1.4], [2.36, -0.94], [1.25, -0.63], [0.94, -1], [0.52, -0.66], [0, -1.16]], 0, 0.29);
        plate(c, s, [[0.31, 1.02], [2.21, -0.86], [1.52, -0.63]], 0.18, 0.04); jet(0.64 * s, 0, -0.61, 0.2);
      });
      hull(MID, 0, 0.13, 0, 1, 0.47, 2.76, 0.05); bridge(0.27, 0.32, 0.57);
      break;
    default:
      hull(c, 0, 0, 0.14, 0.99, 0.72, 3.7, 0.15); bridge(0.19); jet(0, 0, -1.42, 0.41);
      both((s) => {
        plate(c, s, [[0.29, 1], [2, -1.1], [1.98, -1.46], [0.26, -0.92]]);
        hull(DARK, s * 0.69, 0.09, -0.54, 0.47, 0.49, 1.65); jet(s * 0.69, 0.09, -1.18, 0.245);
        fin(s * 0.69, -0.91, 0.31);
      });
      break;
  }
  const root = normalizeRoot(g);
  root.userData.kind = 'raider';
  root.userData.model = i;
  return root;
}

/**
 * Missile model. index 0–3 = basic / Zapper / Bomber / Piercer.
 * Pass casing=true for the uncrafted brownish-gray look.
 */
export function createMissileModel(index = 0, { casing = false } = {}) {
  const i = Math.max(0, Math.min(3, index | 0));
  const g = new THREE.Group();
  const accent = casing ? CASING_GRAY : MISSILE_ACCENTS[i];
  const glow = casing ? CASING_GRAY : MISSILE_GLOWS[i];
  const { add, tube, hull, plate, block } = makeHelpers(g, accent);
  const shine = (o) => {
    o.material.emissive.setHex(glow);
    o.material.emissiveIntensity = casing ? 0.2 : 1;
    return o;
  };
  const band = (color, z, r, h) => tube(color, 0, 0, z, r, h);
  const r = [0.36, 0.38, 0.38, 0.32][i];
  band(i < 3 ? WHITE : DARK, -0.25, r, 2.45);
  tube(MID, 0, 0, -1.53, r * 0.76, 0.31, r * 0.95);
  shine(band(glow, -1.7, r * 0.74, 0.09));
  tube(accent, 0, 0, 1.47, 0.018, 1.04, r);
  if (i > 0) {
    band(DARK, 0.74, r + 0.018, 0.16);
    band(accent, 0.51, r + 0.02, 0.18);
    band(accent, -1.22, r + 0.02, 0.37);
  }
  if (i > 1) both((s) => plate(accent, s, [[r * 0.7, -0.25], [r + 0.51, -1.33], [r + 0.49, -1.74], [r * 0.7, -1.45]], 0, 0.1));
  if (i === 3) both((s) => plate(WHITE, s, [[0.21, 0.88], [0.91, 0.02], [0.91, -0.31], [0.2, 0.21]], 0, 0.09));
  if (i >= 3) {
    hull(WHITE, 0, r * 0.86, -0.27, 0.43, 0.21, 1.57, 0.41);
    shine(block(glow, 0, r + 0.065, -0.46, 0.12, 0.04, 0.55));
    band(MID, -0.96, r + 0.04, 0.13);
  }
  const root = normalizeRoot(g);
  root.userData.kind = 'missile';
  root.userData.model = i;
  root.userData.casing = casing;
  return root;
}

function bakeOnce(build, rotation) {
  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
  renderer.setSize(128, 128, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  const scene = new THREE.Scene();
  const cam = new THREE.OrthographicCamera(-1.28, 1.28, 1.28, -1.28, 0.1, 50);
  cam.position.z = 7;
  const pivot = new THREE.Group();
  scene.add(pivot, new THREE.HemisphereLight(0xfffaff, 0x929bff, 1.65));
  const a = new THREE.DirectionalLight(0xffeede, 2.25);
  a.position.set(-4, 6, 5);
  const b = new THREE.DirectionalLight(0x99ccff, 3);
  b.position.set(3, 3, -4);
  scene.add(a, b);
  const model = build();
  pivot.add(model);
  pivot.rotation.set(rotation.x, rotation.y, rotation.z, rotation.order || 'XYZ');
  renderer.render(scene, cam);
  const url = renderer.domElement.toDataURL('image/png');
  renderer.dispose();
  return url;
}

let missileIcons = null;
let casingIcons = null;
let raiderIcons = null;

function imageFromDataUrl(url) {
  const img = new Image();
  img.src = url;
  return img;
}

export function ensureShipIcons() {
  if (missileIcons) return { missileIcons, casingIcons, raiderIcons };
  missileIcons = [0, 1, 2, 3].map((i) => imageFromDataUrl(bakeOnce(
    () => createMissileModel(i),
    { x: -1.23, y: 0, z: -0.72, order: 'ZXY' },
  )));
  casingIcons = [0, 1, 2, 3].map((i) => imageFromDataUrl(bakeOnce(
    () => createMissileModel(i, { casing: true }),
    { x: -1.23, y: 0, z: -0.72, order: 'ZXY' },
  )));
  raiderIcons = [0, 1, 2, 3].map((i) => imageFromDataUrl(bakeOnce(
    () => createRaiderModel(i),
    { x: 0.88, y: -0.52, z: 0, order: 'XYZ' },
  )));
  return { missileIcons, casingIcons, raiderIcons };
}

export function missileIcon(model, { casing = false } = {}) {
  ensureShipIcons();
  const list = casing ? casingIcons : missileIcons;
  return list[Math.max(0, Math.min(3, model | 0))] || list[0];
}

export function raiderIcon(model = 0) {
  ensureShipIcons();
  return raiderIcons[((model % raiderIcons.length) + raiderIcons.length) % raiderIcons.length];
}
