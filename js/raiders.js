/**
 * Raider mesh pose, arrival spiral, and opacity on the belt.
 */

import * as THREE from 'three';
import { hexCenter } from './hex.js';
import { createRaiderModel } from './ship-models.js';

// The portrait up leans ±20° and the standoff breathes by 10% of the ship.
// Arrival takes 2s: altitude falls in a straight line from three ship-lengths up,
// while the ship flies one shrinking circle and keeps its nose tangent to that circle.
// The ship fades in over the first 0.8s.
const RAIDER_POSE_X = 0.88;
const RAIDER_POSE_Y = -0.52;
const RAIDER_SCALE = 0.38 * 0.85;
const RAIDER_HOVER = 0.35;
const RAIDER_SWAY = (20 * Math.PI) / 180;
const RAIDER_DROP_MS = 2000;
const RAIDER_FADE_MS = 800;
const RAIDER_ARRIVE_UP = 3;
const RAIDER_ARRIVE_RADIUS = 1.15;
const RAIDER_SWAY_RATE = 1.19 * 0.85;
const RAIDER_BOB_RATE = 1.82 * 0.85;
const RAIDER_SIZE_PULSE = 0.1 * 0.8;
const RAIDER_NUDGE_X = -0.03;
const RAIDER_NUDGE_Y = -0.18;

const raiderUp = new THREE.Vector3();
const raiderTangent = new THREE.Vector3();
const raiderSpin = new THREE.Quaternion();
const raiderBox = new THREE.Box3();
const raiderSize = new THREE.Vector3();
const raiderEuler = new THREE.Euler(RAIDER_POSE_X, RAIDER_POSE_Y, 0, 'XYZ');

function raiderPoseUp(lean, target) {
  raiderEuler.z = lean;
  return target.set(0, 1, 0).applyEuler(raiderEuler);
}

function captureRaiderArrival(motion, reduceMotion) {
  const endSec = (motion.t0 + RAIDER_DROP_MS) * 0.001;
  const lean = reduceMotion ? 0 : Math.sin(endSec * RAIDER_SWAY_RATE + motion.sway) * RAIDER_SWAY;
  raiderEuler.z = lean;
  const up = new THREE.Vector3(0, 1, 0).applyEuler(raiderEuler);
  const nose = new THREE.Vector3(0, 0, 1).applyEuler(raiderEuler).normalize();
  const side = new THREE.Vector3().crossVectors(nose, up).normalize();
  motion.arrival = {
    up,
    side,
    rest: new THREE.Quaternion().setFromEuler(raiderEuler),
  };
}

function setRaiderOpacity(root, opacity) {
  const solid = opacity >= 1;
  if (solid && root.userData.solid) return;
  const modeChanged = root.userData.solid !== solid;
  root.userData.solid = solid;
  root.traverse((obj) => {
    const material = obj.material;
    if (!material || !obj.isMesh) return;
    material.opacity = solid ? 1 : opacity;
    if (!modeChanged) return;
    material.transparent = !solid;
    material.depthWrite = solid;
    material.needsUpdate = true;
  });
}

export function createRaiderView({ scene, reduceMotion }) {
  function syncEnemyMesh(state, enemy) {
    if (!state.enemyMeshes) state.enemyMeshes = new Map();
    let mesh = state.enemyMeshes.get(enemy.key);
    if (!mesh) {
      mesh = createRaiderModel(enemy.model || 0);
      mesh.scale.multiplyScalar(RAIDER_SCALE);
      mesh.userData.baseScale = mesh.scale.x;
      raiderBox.setFromObject(mesh);
      raiderBox.getSize(raiderSize);
      mesh.userData.span = Math.max(raiderSize.x, raiderSize.y, raiderSize.z);
      scene.add(mesh);
      state.enemyMeshes.set(enemy.key, mesh);
    }
    if (!enemy.motion) {
      enemy.motion = {
        t0: performance.now(),
        sway: Math.random() * Math.PI * 2,
        bob: Math.random() * Math.PI * 2,
      };
    }
    if (!enemy.motion.arrival) captureRaiderArrival(enemy.motion, reduceMotion);
    const now = performance.now();
    const sec = now * 0.001;
    const sway = reduceMotion ? 0 : Math.sin(sec * RAIDER_SWAY_RATE + enemy.motion.sway);
    const bob = reduceMotion ? 0 : Math.sin(sec * RAIDER_BOB_RATE + enemy.motion.bob);
    const t = reduceMotion ? 1 : Math.min(1, (now - enemy.motion.t0) / RAIDER_DROP_MS);
    const arrived = t >= 1;
    const lean = sway * RAIDER_SWAY;
    const span = mesh.userData.span || RAIDER_SCALE * 2;
    const { up, side, rest } = enemy.motion.arrival;
    const lift = arrived ? raiderPoseUp(lean, raiderUp) : up;
    const along = RAIDER_HOVER + bob * span * 0.1 + (arrived ? 0 : (1 - t) * span * RAIDER_ARRIVE_UP);
    const theta = t * Math.PI * 2;
    const radius = arrived ? 0 : (1 - t) * RAIDER_ARRIVE_RADIUS;
    raiderSpin.setFromAxisAngle(up, theta);
    raiderTangent.copy(side).applyQuaternion(raiderSpin);
    const center = hexCenter(enemy.col, enemy.row);
    mesh.position.set(
      center.x + lift.x * along + RAIDER_NUDGE_X + raiderTangent.x * radius,
      -center.y + lift.y * along + RAIDER_NUDGE_Y + raiderTangent.y * radius,
      lift.z * along + raiderTangent.z * radius,
    );
    if (arrived) mesh.rotation.set(RAIDER_POSE_X, RAIDER_POSE_Y, lean, 'XYZ');
    else mesh.quaternion.copy(raiderSpin).multiply(rest);
    mesh.scale.setScalar(mesh.userData.baseScale * (1 + bob * RAIDER_SIZE_PULSE));
    const fade = reduceMotion ? 1 : Math.min(1, (now - enemy.motion.t0) / RAIDER_FADE_MS);
    setRaiderOpacity(mesh, fade);
    mesh.visible = true;
  }

  function removeEnemyMesh(state, key) {
    const mesh = state?.enemyMeshes?.get(key);
    if (!mesh) return;
    scene.remove(mesh);
    mesh.traverse((obj) => {
      if (obj.geometry) obj.geometry.dispose();
      if (obj.material) {
        if (Array.isArray(obj.material)) obj.material.forEach((mat) => mat.dispose());
        else obj.material.dispose();
      }
    });
    state.enemyMeshes.delete(key);
  }

  function clearEnemyMeshes(state) {
    if (!state?.enemyMeshes) return;
    for (const mesh of state.enemyMeshes.values()) {
      scene.remove(mesh);
      mesh.traverse((obj) => {
        if (obj.geometry) obj.geometry.dispose();
        if (obj.material) {
          if (Array.isArray(obj.material)) obj.material.forEach((mat) => mat.dispose());
          else obj.material.dispose();
        }
      });
    }
    state.enemyMeshes.clear();
  }

  return { syncEnemyMesh, removeEnemyMesh, clearEnemyMeshes };
}
