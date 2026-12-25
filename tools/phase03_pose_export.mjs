// Phase 03: export solved performance poses (bind-space bone matrices) for a
// flyer so the offline renderer can draw the real animated model.
import { writeFileSync } from 'node:fs';
import { performancePoseAt, getPerformance } from '../src/flyerPerformance.js';
import { solvePose } from '../src/flyerPerformanceSolver.js';
const id = process.argv[2];
const times = (process.argv[3] || '0,0.4,0.8,1.2,1.6,2.0,2.4,2.8,3.2,3.5').split(',');
const out = process.argv[4] || `files/phase03/before/poses-${id}.json`;
const res = {};
for (const t of times) {
  const A = solvePose(performancePoseAt(id, parseFloat(t)));
  const bones = {};
  for (const [name, m] of A) {
    const e = m.elements;
    bones[name] = { m: [e[0], e[4], e[8], e[12], e[1], e[5], e[9], e[13], e[2], e[6], e[10], e[14], e[3], e[7], e[11], e[15]] };
  }
  res[t] = bones;
}
writeFileSync(out, JSON.stringify(res));
const def = getPerformance(id);
console.log('wrote', out, Object.keys(res).length, 'poses; duration', def.duration);
