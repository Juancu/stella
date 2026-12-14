/**
 * Pixel-star field behind the belt. Styles come from pixel-stars.json.
 */

import * as THREE from 'three';

export function createStarField({ HEX_HORIZ, HEX_VERT, starSheet, reduceMotion, getView, getCamera }) {
  const STAR_HEX = 1.4;
  const STAR_COLS = 64;
  const STAR_ROWS = 20;
  const STAR_LAYERS = [
    { pixel: 1, opacity: 0.72, parallax: 1.234, drift: 0.489, z: -1 },
    { pixel: 2, opacity: 0.81, parallax: 1, drift: 0.234, z: -0.4 },
    { pixel: 3, opacity: 0.675, parallax: 0.809, drift: 0.094, z: 0.2 },
  ];
  const STAR_PER_LAYER = STAR_COLS * STAR_ROWS;
  const STAR_COUNT = STAR_PER_LAYER * STAR_LAYERS.length;
  const STAR_PERIOD_X = STAR_COLS * STAR_HEX * HEX_HORIZ;
  const STAR_PERIOD_Y = STAR_ROWS * STAR_HEX * HEX_VERT;
  const STAR_TINTS = [
    [1, 1, 1],
    [0.73, 0.84, 1],
    [1, 0.86, 0.62],
    [1, 0.74, 0.84],
    [0.78, 1, 0.9],
  ];
  const starStyles = starSheet.styles;
  const starX = new Float32Array(STAR_COUNT);
  const starY = new Float32Array(STAR_COUNT);
  const starLayer = new Uint8Array(STAR_COUNT);
  const starStyleAttr = new Float32Array(STAR_COUNT);
  const starPhaseAttr = new Float32Array(STAR_COUNT);
  const starTintAttr = new Float32Array(STAR_COUNT * 3);
  const starDurationAttr = new Float32Array(STAR_COUNT);
  const starCountAttr = new Float32Array(STAR_COUNT);
  const starPingAttr = new Float32Array(STAR_COUNT);
  const starOpacityAttr = new Float32Array(STAR_COUNT);
  for (let layer = 0; layer < STAR_LAYERS.length; layer++) {
    const shiftX = layer * STAR_HEX * HEX_HORIZ * 0.47;
    const shiftY = layer * STAR_HEX * 0.31;
    for (let n = 0; n < STAR_PER_LAYER; n++) {
      const i = layer * STAR_PER_LAYER + n;
      const style = starStyles[i % starStyles.length];
      const tint = STAR_TINTS[Math.floor(Math.random() * STAR_TINTS.length)];
      const col = n % STAR_COLS;
      const row = (n / STAR_COLS) | 0;
      const angle = Math.random() * Math.PI * 2;
      const nudge = STAR_HEX * 0.15;
      starX[i] = col * STAR_HEX * HEX_HORIZ + Math.cos(angle) * nudge + shiftX;
      starY[i] = -((row + (col & 1 ? 0.5 : 0)) * STAR_HEX * HEX_VERT + Math.sin(angle) * nudge + shiftY);
      starLayer[i] = layer;
      starOpacityAttr[i] = STAR_LAYERS[layer].opacity;
      starStyleAttr[i] = i % starStyles.length;
      starPhaseAttr[i] = Math.random() * 4000;
      starTintAttr.set(tint, i * 3);
      starDurationAttr[i] = style.duration;
      starCountAttr[i] = style.frames.length;
      starPingAttr[i] = style.mode === 'pingpong' ? 1 : 0;
    }
  }

  function starAtlas() {
    const cols = starStyles.length;
    const rows = Math.max(...starStyles.map((style) => style.frames.length));
    const canvas = document.createElement('canvas');
    canvas.width = cols * 9;
    canvas.height = rows * 9;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';
    starStyles.forEach((style, styleIndex) => {
      style.frames.forEach((frame, frameIndex) => {
        for (const pixel of frame) {
          ctx.fillRect(styleIndex * 9 + (pixel % 9), frameIndex * 9 + Math.floor(pixel / 9), 1, 1);
        }
      });
    });
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.LinearSRGBColorSpace;
    texture.magFilter = THREE.NearestFilter;
    texture.minFilter = THREE.NearestFilter;
    texture.generateMipmaps = false;
    texture.flipY = false;
    texture.needsUpdate = true;
    return { texture, cols, rows };
  }

  const stars = starAtlas();
  const starUniforms = {
    atlas: { value: stars.texture },
    atlasSize: { value: new THREE.Vector2(stars.texture.image.width, stars.texture.image.height) },
    time: { value: 0 },
    variation: { value: 1 },
  };
  const starMaterial = new THREE.ShaderMaterial({
    uniforms: starUniforms,
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    vertexShader: `
    attribute float aStyle;
    attribute float aPhase;
    attribute vec3 aTint;
    attribute float aDuration;
    attribute float aCount;
    attribute float aPing;
    attribute float aOpacity;
    uniform float time;
    varying vec2 vUv;
    varying float vStyle;
    varying vec3 vTint;
    varying float vFrame;
    varying float vOpacity;
    void main() {
      vUv = uv;
      vStyle = aStyle;
      vTint = aTint;
      vOpacity = aOpacity;
      float n = max(floor(aCount + 0.5), 1.0);
      float k = floor((time + aPhase) / max(aDuration, 1.0));
      if (aPing > 0.5 && n > 1.0) {
        float cycle = 2.0 * n - 2.0;
        k = mod(k, cycle);
        if (k >= n) k = cycle - k;
      } else {
        k = mod(k, n);
      }
      vFrame = clamp(floor(k + 0.001), 0.0, n - 1.0);
      vec4 world = instanceMatrix * vec4(position, 1.0);
      gl_Position = projectionMatrix * modelViewMatrix * world;
    }
  `,
    fragmentShader: `
    precision highp float;
    varying vec2 vUv;
    varying float vStyle;
    varying vec3 vTint;
    varying float vFrame;
    varying float vOpacity;
    uniform sampler2D atlas;
    uniform vec2 atlasSize;
    uniform float variation;
    void main() {
      float col = min(vUv.x * 9.0, 8.999);
      float row = min((1.0 - vUv.y) * 9.0, 8.999);
      vec2 uv = (floor(vec2(vStyle * 9.0 + col, vFrame * 9.0 + row)) + 0.5) / atlasSize;
      if (texture2D(atlas, uv).a < 0.5) discard;
      gl_FragColor = vec4(mix(vec3(1.0), vTint, variation), vOpacity);
    }
  `,
  });
  const starGeometry = new THREE.PlaneGeometry(1, 1);
  starGeometry.setAttribute('aStyle', new THREE.InstancedBufferAttribute(starStyleAttr, 1));
  starGeometry.setAttribute('aPhase', new THREE.InstancedBufferAttribute(starPhaseAttr, 1));
  starGeometry.setAttribute('aTint', new THREE.InstancedBufferAttribute(starTintAttr, 3));
  starGeometry.setAttribute('aDuration', new THREE.InstancedBufferAttribute(starDurationAttr, 1));
  starGeometry.setAttribute('aCount', new THREE.InstancedBufferAttribute(starCountAttr, 1));
  starGeometry.setAttribute('aPing', new THREE.InstancedBufferAttribute(starPingAttr, 1));
  starGeometry.setAttribute('aOpacity', new THREE.InstancedBufferAttribute(starOpacityAttr, 1));
  const starMesh = new THREE.InstancedMesh(starGeometry, starMaterial, STAR_COUNT);
  starMesh.frustumCulled = false;
  starMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const starScene = new THREE.Scene();
  starScene.add(starMesh);
  const starCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 10);
  starCamera.position.set(0, 0, 5);
  const starDummy = new THREE.Object3D();

  function wrapSigned(value, period) {
    return value - Math.round(value / period) * period;
  }

  function step() {
    const view = getView();
    const camera = getCamera();
    const cssW = Math.max(1, view.cssW || 1);
    const cssH = Math.max(1, view.cssH || 1);
    const cx = (camera.left + camera.right) / 2;
    const cy = (camera.top + camera.bottom) / 2;
    const viewW = camera.right - camera.left || 1;
    const viewH = camera.top - camera.bottom || 1;
    const clock = reduceMotion ? 0 : performance.now() * 0.001;
    starUniforms.time.value = reduceMotion ? 0 : performance.now() * 0.63;
    starCamera.left = -cssW / 2;
    starCamera.right = cssW / 2;
    starCamera.top = cssH / 2;
    starCamera.bottom = -cssH / 2;
    starCamera.updateProjectionMatrix();
    for (let i = 0; i < STAR_COUNT; i++) {
      const layer = STAR_LAYERS[starLayer[i]];
      const slide = reduceMotion ? 0 : -clock * layer.drift;
      const relX = wrapSigned(starX[i] + slide - cx * layer.parallax, STAR_PERIOD_X);
      const relY = wrapSigned(starY[i] - cy, STAR_PERIOD_Y);
      const pixels = 9 * layer.pixel;
      const ox = pixels % 2 ? 0.5 : 0;
      const px = Math.round((relX / viewW) * cssW - ox) + ox;
      const py = Math.round((relY / viewH) * cssH - ox) + ox;
      starDummy.position.set(px, py, layer.z);
      starDummy.rotation.set(0, 0, 0);
      starDummy.scale.set(pixels, pixels, 1);
      starDummy.updateMatrix();
      starMesh.setMatrixAt(i, starDummy.matrix);
    }
    starMesh.instanceMatrix.needsUpdate = true;
  }

  return { scene: starScene, camera: starCamera, step };
}
