// A news helicopter circling the block. Hit it and it comes down hard.
import * as THREE from 'three';

const WORLD_GROUP = 0x00010007;

export function createHeli(RAPIER, world, scene, config) {
  const group = new THREE.Group();
  const bodyMat = new THREE.MeshLambertMaterial({ color: 0x243b52 });
  const darkMat = new THREE.MeshLambertMaterial({ color: 0x161d25 });
  const glassMat = new THREE.MeshLambertMaterial({ color: 0x9fd4e8, emissive: 0x2a4a5a });
  const metalMat = new THREE.MeshLambertMaterial({ color: 0x8d949c });
  const redMat = new THREE.MeshLambertMaterial({ color: 0xc23b2c });

  const put = (geo, mat, pos, rot) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(pos[0], pos[1], pos[2]);
    if (rot) m.rotation.set(rot[0], rot[1], rot[2]);
    m.castShadow = true;
    m.receiveShadow = true;
    group.add(m);
    return m;
  };

  // cabin
  put(new THREE.BoxGeometry(1.9, 1.05, 1.15), bodyMat, [0, 0, 0]);
  put(new THREE.BoxGeometry(1.0, 0.72, 1.0), glassMat, [0.62, 0.06, 0]);
  put(new THREE.BoxGeometry(0.5, 0.5, 1.06), bodyMat, [-0.95, 0.1, 0]);
  // tail boom
  put(new THREE.BoxGeometry(2.3, 0.24, 0.24), bodyMat, [-2.1, 0.16, 0]);
  put(new THREE.BoxGeometry(0.5, 0.62, 0.1), redMat, [-3.15, 0.42, 0]);
  // skids
  for (const sz of [-1, 1]) {
    put(new THREE.CylinderGeometry(0.045, 0.045, 2.2, 8), metalMat, [-0.1, -0.72, sz * 0.62], [0, 0, Math.PI / 2]);
    put(new THREE.CylinderGeometry(0.035, 0.035, 0.4, 6), metalMat, [0.5, -0.45, sz * 0.62], [0.3, 0, 0]);
    put(new THREE.CylinderGeometry(0.035, 0.035, 0.4, 6), metalMat, [-0.6, -0.45, sz * 0.62], [-0.3, 0, 0]);
  }
  // rotor mast + blades
  put(new THREE.CylinderGeometry(0.07, 0.09, 0.4, 8), metalMat, [0, 0.62, 0]);
  const rotor = new THREE.Group();
  rotor.position.set(0, 0.82, 0);
  group.add(rotor);
  const blade = new THREE.BoxGeometry(3.6, 0.035, 0.18);
  const bladeMesh = new THREE.Mesh(blade, darkMat);
  bladeMesh.castShadow = true;
  rotor.add(bladeMesh);
  const bladeMesh2 = new THREE.Mesh(blade, darkMat);
  bladeMesh2.rotation.y = Math.PI / 2;
  bladeMesh2.castShadow = true;
  rotor.add(bladeMesh2);
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.1, 8), metalMat);
  rotor.add(hub);
  // tail rotor
  const tailRotor = new THREE.Group();
  tailRotor.position.set(-3.2, 0.5, 0.16);
  group.add(tailRotor);
  const tBlade = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.9, 0.06), darkMat);
  tailRotor.add(tBlade);
  const tBlade2 = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 0.9), darkMat);
  tailRotor.add(tBlade2);

  scene.add(group);

  // physics: one kinematic box so the flyer can actually hit the cabin
  const body = world.createRigidBody(
    RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(0, 12, 0)
  );
  const collider = world.createCollider(
    RAPIER.ColliderDesc.cuboid(1.25, 0.75, 0.75)
      .setCollisionGroups(WORLD_GROUP)
      .setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS),
    body
  );

  const cfg = config || {};
  const centre = cfg.centre || { x: 5, z: 0 };
  const radius = cfg.radius ?? 15.5;
  const height = cfg.height ?? 12.4;
  const speed = cfg.speed ?? 0.26;
  // a level can fly two choppers: `phase` starts them apart on their circles
  // and `dir` sends one of them the other way round, so they never stack
  const phase = cfg.phase ?? Math.random() * Math.PI * 2;
  const dir = cfg.dir ?? 1;

  const state = {
    t: phase,
    mode: 'fly', // fly | crash | gone
    x: 0,
    y: height,
    z: 0,
    crashT: 0,
    vel: { x: 0, y: 0, z: 0 },
    rotorSpeed: 26,
    hitOnce: false,
  };

  function place() {
    group.position.set(state.x, state.y, state.z);
    body.setNextKinematicTranslation({ x: state.x, y: state.y + 0.2, z: state.z });
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, state.yaw || 0, state.bank || 0, 'YZX'));
    group.quaternion.copy(q);
    body.setNextKinematicRotation({ x: q.x, y: q.y, z: q.z, w: q.w });
  }

  function update(dt) {
    if (state.mode === 'gone') return;
    if (state.mode === 'fly') {
      state.t += dt * speed * dir;
      const a = state.t;
      state.x = centre.x + Math.cos(a) * radius;
      state.z = centre.z + Math.sin(a) * radius;
      state.y = height + Math.sin(a * 2.1) * 0.55;
      // face along the circle, bank into the turn; a chopper flying the other
      // way round faces the other way and banks the other way
      state.yaw = dir < 0 ? Math.PI / 2 - a : -a - Math.PI / 2;
      state.bank = 0.22 * dir;
      state.rotorSpeed = 26;
    } else if (state.mode === 'crash') {
      state.crashT += dt;
      state.vel.y -= 15 * dt;
      state.x += state.vel.x * dt;
      state.y += state.vel.y * dt;
      state.z += state.vel.z * dt;
      state.bank += dt * 4.2;
      state.yaw += dt * 1.4;
      state.rotorSpeed = Math.max(0, state.rotorSpeed - dt * 22);
      if (state.y <= 1.5 || state.crashT > 6) {
        state.mode = 'gone';
        group.visible = false;
        body.setTranslation({ x: state.x, y: -90, z: state.z }, true);
        return { impact: { x: state.x, y: Math.max(0.6, state.y), z: state.z } };
      }
    }
    rotor.rotation.y += dt * state.rotorSpeed;
    tailRotor.rotation.x += dt * state.rotorSpeed * 2.4;
    place();
    return null;
  }

  /** returns false if it was already hit */
  function hit() {
    if (state.mode !== 'fly') return false;
    state.mode = 'crash';
    state.crashT = 0;
    state.vel = {
      x: (Math.random() - 0.5) * 5,
      y: -2,
      z: (Math.random() - 0.5) * 5,
    };
    return true;
  }

  function reset() {
    state.mode = 'fly';
    state.t = phase;
    state.crashT = 0;
    state.bank = 0.22;
    state.rotorSpeed = 26;
    group.visible = true;
    update(0.016);
  }

  update(0.016);

  return {
    group,
    body,
    collider,
    update,
    hit,
    reset,
    mode: () => state.mode,
    position: () => ({ x: state.x, y: state.y, z: state.z }),
  };
}
