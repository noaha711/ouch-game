// Development-only slingshot trajectory overlay. It is loaded only when the page
// is opened with ?traj=1 in a development or diagnostic session, so normal play
// never downloads, builds or draws anything from this file.
//
// It draws the predicted arc for a grid of power / yaw / pitch pulls from the
// level's sling (the same flightPath the aim ladder uses) and records the real
// flight trail of a live shot, so environmental placement can be judged against
// the shots a player can actually take.
import * as THREE from 'three';
import { CONFIG } from './config.js';
import { aimSpeed, launchScale, flightPath, pouchOrigin } from './aim.js';

const POWER_COLORS = [0x4fd1ff, 0x6ee76e, 0xffe45e, 0xff9a3c, 0xff4d4d];
const GRID = {
  powers: [0.1, 0.25, 0.5, 0.8, 1.0],
  yaws: [-0.8, -0.4, 0, 0.4, 0.8],
  pitches: [-0.2, 0.15, 0.5, 0.85],
};

export function createTrajectoryDebug({ scene, levelId = 'themepark' } = {}) {
  const group = new THREE.Group();
  group.name = 'traj-debug';
  group.visible = false;
  if (scene) scene.add(group);
  const scale = launchScale(levelId);
  const arcs = new THREE.Group();
  arcs.name = 'traj-arcs';
  const trails = new THREE.Group();
  trails.name = 'traj-trails';
  group.add(arcs, trails);
  const markMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, depthWrite: false });
  const dotGeo = new THREE.SphereGeometry(0.42, 10, 8);
  let lastPlot = [];

  const clearGroup = (g) => {
    for (let i = g.children.length - 1; i >= 0; i -= 1) {
      const c = g.children[i];
      g.remove(c);
      if (c.geometry) c.geometry.dispose();
      if (c.material) c.material.dispose();
    }
  };

  /** Rows the grid actually produces: where each arc lands and how high it gets. */
  function grid(opts = {}) {
    const powers = opts.powers || GRID.powers;
    const yaws = opts.yaws || GRID.yaws;
    const pitches = opts.pitches || GRID.pitches;
    const rows = [];
    for (const power of powers) {
      for (const yaw of yaws) {
        for (const pitch of pitches) {
          const origin = pouchOrigin(power, yaw, pitch);
          const path = flightPath(origin, power, yaw, pitch, scale);
          let apex = origin.y;
          for (let i = 0; i <= 30; i += 1) apex = Math.max(apex, path.at((path.t * i) / 30).y);
          rows.push({
            power, yaw, pitch,
            x: +path.x.toFixed(2), z: +path.z.toFixed(2), apex: +apex.toFixed(2),
            time: +path.t.toFixed(2), speed: +aimSpeed(power, scale).toFixed(2),
          });
        }
      }
    }
    return rows;
  }

  /** Draw the predicted arc grid: one line per shot, a ground dot at its landing. */
  function plot(opts = {}) {
    clearGroup(arcs);
    const powers = opts.powers || GRID.powers;
    const yaws = opts.yaws || GRID.yaws;
    const pitches = opts.pitches || GRID.pitches;
    const rows = [];
    for (let pi = 0; pi < powers.length; pi += 1) {
      const power = powers[pi];
      const color = POWER_COLORS[pi % POWER_COLORS.length];
      for (const yaw of yaws) {
        for (const pitch of pitches) {
          const origin = pouchOrigin(power, yaw, pitch);
          const path = flightPath(origin, power, yaw, pitch, scale);
          const pts = [];
          const N = 36;
          for (let i = 0; i <= N; i += 1) {
            const at = path.at((path.t * i) / N);
            pts.push(new THREE.Vector3(at.x, Math.max(0.35, at.y), at.z));
          }
          const geo = new THREE.BufferGeometry().setFromPoints(pts);
          const mat = new THREE.LineBasicMaterial({
            color, transparent: true, opacity: yaw === 0 ? 0.85 : 0.32, depthWrite: false,
          });
          arcs.add(new THREE.Line(geo, mat));
          // landing ring on the ground for the straight shot and the hard angles
          if (yaw === 0 || Math.abs(yaw) === Math.max(...yaws.map(Math.abs))) {
            const dot = new THREE.Mesh(dotGeo, markMat.clone());
            dot.material.color.setHex(color);
            dot.scale.setScalar(yaw === 0 ? 1 : 0.7);
            dot.position.set(path.x, 0.45, path.z);
            arcs.add(dot);
          }
          rows.push({ power, yaw, pitch, x: path.x, z: path.z, time: path.t });
        }
      }
    }
    lastPlot = rows;
    return rows.length;
  }

  /** Begin a live trail for the shot just released. */
  function startShot(power = 1, yaw = 0, pitch = CONFIG.launch.pitchBase) {
    const pi = Math.max(0, GRID.powers.findIndex((p) => power <= p + 0.06));
    const color = POWER_COLORS[pi === -1 ? POWER_COLORS.length - 1 : pi];
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(3 * 600), 3));
    geo.setDrawRange(0, 0);
    const line = new THREE.Line(geo, new THREE.LineBasicMaterial({ color, depthTest: false, transparent: true, opacity: 0.95 }));
    line.userData = { count: 0, power, yaw, pitch };
    line.frustumCulled = false;
    trails.add(line);
    // keep only the newest eight trails so a long session does not pile up
    while (trails.children.length > 8) {
      const old = trails.children[0];
      trails.remove(old);
      if (old.geometry) old.geometry.dispose();
      if (old.material) old.material.dispose();
    }
    return true;
  }

  /** Append one sample of the flying body to the newest trail. */
  function sample(pos) {
    const line = trails.children[trails.children.length - 1];
    if (!line || !pos) return;
    const ud = line.userData;
    if (ud.count >= 600) return;
    const arr = line.geometry.attributes.position.array;
    arr[ud.count * 3] = pos.x;
    arr[ud.count * 3 + 1] = pos.y;
    arr[ud.count * 3 + 2] = pos.z;
    ud.count += 1;
    line.geometry.setDrawRange(0, ud.count);
    line.geometry.attributes.position.needsUpdate = true;
    line.geometry.computeBoundingSphere();
  }

  function clearTrails() {
    clearGroup(trails);
    return true;
  }

  return {
    group,
    show() { group.visible = true; if (!arcs.children.length) plot(); return true; },
    hide() { group.visible = false; return true; },
    toggle() { group.visible = !group.visible; if (group.visible && !arcs.children.length) plot(); return group.visible; },
    plot,
    grid,
    startShot,
    sample,
    clearTrails,
    count: () => ({ arcs: arcs.children.length, trails: trails.children.length, grid: lastPlot.length }),
    visible: () => group.visible,
  };
}
