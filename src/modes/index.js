// Loading this module registers every mini-game. Order here is the order the
// hub does not care about — cards are ordered by the CHALLENGES list — so new
// modes can be appended.
//
// To add one: drop a file in this folder that calls registerMode, add its import
// below, then add a def in challenges.js with `mode: '<id>'`. Nothing in
// main.js needs to change; see README.md in this folder.
import './pin.js';
import './blast.js';
import './bumper.js';
import './wave.js';
import './hunt.js';
import './air.js';

export {
  registerMode, getMode, hasMode, listModes, modeIds, modeLabel, launchWord, modeDetail,
} from './registry.js';
export { TARGET_POINTS, RING_POINTS } from './points.js';
export { updateRingGuides } from './markers.js';
