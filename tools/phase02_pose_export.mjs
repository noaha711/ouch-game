// Phase 02: export Viper's solved performance poses (bind-space bone
// matrices) so the offline renderer can draw the real animated model.
import { writeFileSync } from 'node:fs';
import { performancePoseAt } from '../src/flyerPerformance.js';
import { solvePose, clearPerformancePose, restPose } from '../src/flyerPerformanceSolver.js';
const times = (process.argv[2] || '0,0.30,0.58,0.70,0.84,0.98,1.34,1.50,1.70,2.00,2.46,2.70,2.90,3.30').split(',');
const out = process.argv[3] || 'files/phase02/poses.json';
const res = {};
for (const t of times) {
  const A = solvePose(performancePoseAt('viper-vale', parseFloat(t)));
  const bones = {};
  for (const [name, m] of A) {
    const e = m.elements; // column-major
    bones[name] = { m: [e[0], e[4], e[8], e[12], e[1], e[5], e[9], e[13], e[2], e[6], e[10], e[14], e[3], e[7], e[11], e[15]] };
  }
  res[t] = bones;
}
writeFileSync(out, JSON.stringify(res));
console.log('wrote', out, Object.keys(res).length, 'poses');
