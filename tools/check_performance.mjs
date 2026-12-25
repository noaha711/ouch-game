// Quick numeric check of the Phase 3 solver: bone lengths, joints, contacts.
import * as THREE from 'three';
import { PERFORMANCE_IDS, getPerformance, performancePoseAt, idlePoseFor, createPerformanceController } from '../src/flyerPerformance.js';
import { solvePose, LEG_LEN, ARM_LEN, PIVOT } from '../src/flyerPerformanceSolver.js';

const A = process.argv[2];
const ids = A ? [A] : PERFORMANCE_IDS;
for (const id of ids) {
  const def = getPerformance(id);
  let maxLeg = 0, maxArm = 0;
  const hipL = new THREE.Vector3(), kneeL = new THREE.Vector3(), ankleL = new THREE.Vector3();
  for (let t = 0; t <= def.duration; t += 0.05) {
    const p = performancePoseAt(id, t);
    const M = solvePose(p);
    for (const s of ['L', 'R']) {
      const hip = (s === 'L' ? PIVOT.hipL : PIVOT.hipR).clone().applyMatrix4(M.get('pelvis'));
      const knee = (s === 'L' ? PIVOT.kneeL : PIVOT.kneeR).clone().applyMatrix4(M.get('thigh' + s));
      const ankle = (s === 'L' ? PIVOT.ankleL : PIVOT.ankleR).clone().applyMatrix4(M.get('shin' + s));
      maxLeg = Math.max(maxLeg, Math.abs(hip.distanceTo(knee) - LEG_LEN.thigh), Math.abs(knee.distanceTo(ankle) - LEG_LEN.shin));
      const sh = (s === 'L' ? PIVOT.shoulderL : PIVOT.shoulderR).clone().applyMatrix4(M.get('torso'));
      const el = (s === 'L' ? PIVOT.elbowL : PIVOT.elbowR).clone().applyMatrix4(M.get('armU' + s));
      const hand = (s === 'L' ? PIVOT.ankleL : PIVOT.ankleR); // placeholder
      const wrist = (s === 'L' ? PIVOT.wristL : PIVOT.wristR).clone().applyMatrix4(M.get('armL' + s));
      maxArm = Math.max(maxArm, Math.abs(sh.distanceTo(el) - ARM_LEN.upper));
    }
  }
  console.log(id, 'duration', def.duration, 'reduced', def.reduced.duration, 'legLenErr', maxLeg.toExponential(2), 'armLenErr', maxArm.toExponential(2));
}
const c = createPerformanceController(null, 'noah');
console.log('noah idle py', c.update(0.1).py.toFixed(3), 'play', c.play('test'), 'playAgain', c.play('test'));
for (let i = 0; i < 400; i++) c.update(1 / 30);
console.log('noah after 13.3s', 'playing', c.isPlaying(), 'phase', c.phase, 'sounds', c.soundLog.length, 'time', c.time);
