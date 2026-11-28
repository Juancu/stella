import * as THREE from 'three';

const RADIUS = 60;

function studioEnv(renderer) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xb7dcff);
  const geo = new THREE.SphereGeometry(1, 24, 16);
  const place = (color, x, y, z, scale) => {
    const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color }));
    mesh.position.set(x, y, z);
    mesh.scale.setScalar(scale);
    scene.add(mesh);
  };
  place(0xffffff, 2.2, 3.4, 1.5, 1.6);
  place(0x7ec8ff, -3.2, 1.2, -1, 2.4);
  place(0xfff4d2, 3.4, -0.6, 0.4, 1.8);
  place(0x16304f, -1.2, -3.2, -2, 2.8);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const map = pmrem.fromScene(scene, 0.04).texture;
  pmrem.dispose();
  geo.dispose();
  return map;
}

export function createHeadSphere(canvas) {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    alpha: true,
    antialias: true,
    premultipliedAlpha: true,
  });
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;

  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 2000);
  camera.position.z = 500;

  const material = new THREE.MeshPhysicalMaterial({
    color: 0x8ecaff,
    metalness: 0.08,
    roughness: 0.04,
    clearcoat: 1,
    clearcoatRoughness: 0.03,
    reflectivity: 0.9,
    envMapIntensity: 1.7,
    transparent: true,
    opacity: 0.45,
    ior: 1.45,
  });
  material.envMap = studioEnv(renderer);

  const mesh = new THREE.Mesh(new THREE.SphereGeometry(RADIUS, 64, 48), material);
  scene.add(mesh);

  scene.add(new THREE.AmbientLight(0xd7ecff, 0.45));
  const key = new THREE.DirectionalLight(0xffffff, 2.4);
  key.position.set(120, 180, 260);
  scene.add(key);
  const rim = new THREE.DirectionalLight(0x9fd4ff, 1.6);
  rim.position.set(-180, -40, 120);
  scene.add(rim);

  let width = 0;
  let height = 0;

  function resize(w, h) {
    width = Math.max(1, w);
    height = Math.max(1, h);
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    renderer.setSize(width, height, false);
    camera.left = -width / 2;
    camera.right = width / 2;
    camera.top = height / 2;
    camera.bottom = -height / 2;
    camera.updateProjectionMatrix();
  }

  function render(state) {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (w !== width || h !== height) resize(w, h);
    mesh.position.set(state.screenX - width / 2, height / 2 - state.screenY, state.z);
    mesh.scale.set(state.scaleX, state.scaleY, state.scaleZ);
    material.opacity = state.opacity;
    material.transparent = state.opacity < 0.999;
    material.color.set(state.color);
    renderer.render(scene, camera);
  }

  return { render };
}

export function createBubbleLayer(canvas) {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    alpha: true,
    antialias: true,
    premultipliedAlpha: true,
  });
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;

  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 2000);
  camera.position.z = 500;

  const geometry = new THREE.SphereGeometry(RADIUS, 48, 32);
  const material = new THREE.MeshPhysicalMaterial({
    color: 0x003666,
    metalness: 0.08,
    roughness: 0.04,
    clearcoat: 1,
    clearcoatRoughness: 0.03,
    reflectivity: 0.9,
    envMapIntensity: 1.7,
    transparent: true,
    opacity: 0.56,
    ior: 1.45,
  });
  material.envMap = studioEnv(renderer);

  scene.add(new THREE.AmbientLight(0xd7ecff, 0.45));
  const key = new THREE.DirectionalLight(0xffffff, 2.4);
  key.position.set(120, 180, 260);
  scene.add(key);
  const rim = new THREE.DirectionalLight(0x9fd4ff, 1.6);
  rim.position.set(-180, -40, 120);
  scene.add(rim);

  const meshes = [];
  let width = 0;
  let height = 0;

  function resize(w, h) {
    width = Math.max(1, w);
    height = Math.max(1, h);
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    renderer.setSize(width, height, false);
    camera.left = -width / 2;
    camera.right = width / 2;
    camera.top = height / 2;
    camera.bottom = -height / 2;
    camera.updateProjectionMatrix();
  }

  function render(items) {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (w < 2 || h < 2) return;
    if (w !== width || h !== height) resize(w, h);
    while (meshes.length < items.length) {
      const bubble = new THREE.Mesh(geometry, material);
      scene.add(bubble);
      meshes.push(bubble);
    }
    for (let i = 0; i < meshes.length; i++) {
      const item = items[i];
      const bubble = meshes[i];
      bubble.visible = !!item;
      if (!item) continue;
      bubble.position.set(item.screenX - width / 2, height / 2 - item.screenY, item.z);
      bubble.scale.set(item.scaleX, item.scaleY, item.scaleZ);
    }
    if (items.length) {
      material.opacity = items[0].opacity;
      material.color.set(items[0].color);
    }
    renderer.render(scene, camera);
  }

  return { render };
}
