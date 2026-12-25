// Selection choreography: one short, repeatable pose sequence per flyer.
//
// Every step is a target pose held for `d` seconds, eased from the step before.
// The vocabulary is deliberately small — upper arms, forearms, head, torso lean,
// the whole body's turn/bob, and (new) a hip-pivoted flip, a side tilt, a
// sideways step and a squash — because that is exactly what the shared rig can
// move in the menu without touching physics or colliders.
//
// Angles assume the menu's shoulder pivot: the upper arm swings from the top of
// the shoulder, the forearm hangs from the elbow and folds forward. Small Z
// values keep a hand near the chest; large Z (around ±1.3-2.6) throws an arm
// out or straight up. X brings an arm forward in front of the body.
//
// Whole-body channels turn about the pelvis, never the feet:
//   flip    radians about X: 2*PI is one front flip, 0 is upright
//   roll    radians about Z: a small side tilt for weight shifts and corners
//   x       metres sideways: a step, always returns to 0
//   squash  0-0.1: the body compresses on a landing, 0 is none
// Because the pivot is the hip, a rotation can never drag a shoulder through
// the floor: buy the air with `y` and the body turns in place around its middle.
//
// Each sequence follows the same shape, so the roster feels authored rather
// than animated: wind-up, a fast accent, one frame of overshoot, a held poster
// pose in the character's own silhouette, then a release into the idle. One
// verb each — a robot boots, a punk backflips, a nurse checks your pulse — so
// two flyers never share a move.
//
// The gestures are drawn from each character's archetype and costume:
//   Noah        deadpan look both ways, palm-up shrug, glasses nudge
//   Chrome      boots up: eyes off, head snaps, scans, crosses its arms
//   Drifter     digs in the satchel, holds up the find, blows the dust off
//   Emerald     draws an invisible blade, swings, stumbles, fist to the sky
//   Viper       parkour crouch, scans both exits, vaults, lands, points
//   Jinx        bouncy jungle dance, full spinning hop, cheeky point
//   Jack        cracks knuckles, points at himself: done this before
//   Riot        backflip, heavy landing, horns up, headbang
//   Nurse       reads the clipboard, double-take, checks your pulse
//   Mercy       slow coat turn, over-the-shoulder look, folded arms
//   Bone        comedy rattle, head lolls, catches it, polite bow
//   Captain     spyglass to the eye, sweeping "ahoy", hands on belt
//   Office      straightens tie, checks watch twice, long tired sigh
//   Throttle    taps helmet, revs the throttle, leans into a corner
//   Castaway    wobbles, windmills, hops to catch it, shaky thumbs-up
//   Vacation    camera up, peace sign, turns for the better angle
//
// A step can set `ease`: "snap" gives servo-like stepped motion, "linear" gives
// a hard headbang/throttle jolt or a constant spin. Everything else smooths.
//
// Keep each sequence between roughly 2.5 and 4.5 seconds: long enough to read,
// short enough to replay while flicking through the rail.

export const SEQUENCES = {
  // NOAH — "shrugs it off": checks both ways, palms up, nudges the glasses.
  noah: [
    { d: 0.5, armL: 0.1, armR: -0.1, armLX: 0.05, armRX: 0.05, elbowL: 0.15, elbowR: 0.15, headY: -0.4, headX: 0.1, leanZ: -0.03 },
    { d: 0.4, headY: 0.5, headX: 0.08, leanZ: 0.03 },
    { d: 0.35, armL: 0.55, armR: -0.55, armLX: 0.4, armRX: 0.4, elbowL: -1.5, elbowR: 1.5, headX: -0.06, leanX: -0.04 },
    { d: 0.3, armL: 0.6, armR: -0.6, armLX: 0.45, armRX: 0.45, elbowL: -1.7, elbowR: 1.7, headX: -0.1, headZ: 0.06 },
    { d: 0.45, armL: 0.2, armR: 0.05, armLX: 0.6, armRX: 1.2, elbowL: 0.3, elbowR: 2.35, headX: 0.12, headY: 0.12 },
    { d: 0.3, armL: 0.2, armR: 0.08, armLX: 0.6, armRX: 1.22, elbowL: 0.3, elbowR: 2.42, headX: 0.14, headZ: 0.04 },
    { d: 0.35, armL: 0.15, armR: -0.15, armLX: 0.2, armRX: 0.2, elbowL: 0.3, elbowR: 0.3, headY: 0.18, headX: -0.02 },
    { d: 0.5, headY: 0.1, headX: 0.03, y: 0 },
    { d: 0.4 },
  ],

  // CHROME REAPER — "boots up": power drops, servos snap him upright, he scans
  // the room, tests each arm, then folds them. Symmetry and hard stops only.
  startup: [
    { d: 0.45, glow: 0, headX: 0.42, leanX: 0.1, armL: 0.05, armR: -0.05, ease: 'snap' },
    { d: 0.2, glow: 0, headX: 0.42, leanX: 0.1, ease: 'snap' },
    { d: 0.22, glow: 1, headX: -0.08, leanX: 0, ease: 'snap' },
    { d: 0.3, glow: 1, headY: -0.75, ease: 'snap' },
    { d: 0.3, glow: 1, headY: 0.75, ease: 'snap' },
    { d: 0.25, glow: 1, headY: 0, armL: 0.4, armLX: 0.6, elbowL: 0.9, ease: 'snap' },
    { d: 0.25, glow: 1, armL: 0.1, armLX: 0.05, elbowL: 0.2, armR: -0.4, armRX: 0.6, elbowR: 0.9, ease: 'snap' },
    { d: 0.3, glow: 1, armL: 0.15, armR: -0.15, armLX: 0.1, armRX: 0.1, elbowL: 0.3, elbowR: 0.3, y: 0, squash: 0.05, leanX: 0.12, ease: 'snap' },
    { d: 0.3, glow: 1, y: 0.01, squash: 0, leanX: 0, headX: 0.05, ease: 'snap' },
    { d: 0.4, glow: 1, armL: 0.62, armR: -0.62, armLX: 1.05, armRX: 1.05, elbowL: 2.25, elbowR: 2.25, headX: -0.06, ease: 'snap' },
    { d: 0.5, glow: 1, armL: 0.63, armR: -0.63, armLX: 1.06, armRX: 1.06, elbowL: 2.26, elbowR: 2.26, headX: -0.02 },
    { d: 0.45, glow: 1 },
  ],

  // DUSTY DRIFTER — "the find": into the satchel, up with the prize, dust blown
  // off it, then a long scan of a horizon nobody else can see.
  drifter: [
    { d: 0.4, armR: -0.15, armRX: 0.35, elbowR: 0.9, headX: 0.25, leanX: 0.08, leanZ: -0.03 },
    { d: 0.3, armR: -0.3, armRX: 0.55, elbowR: 1.4, headX: 0.3, leanX: 0.12 },
    { d: 0.35, armL: 0.15, armR: 0.12, armLX: 0.1, armRX: 1.25, elbowR: 2.25, headX: 0.18, headZ: -0.08, leanX: -0.02 },
    { d: 0.4, armL: 0.15, armR: 0.15, armLX: 0.1, armRX: 1.3, elbowR: 2.3, headX: 0.2, headZ: 0.06 },
    { d: 0.3, armL: 0.15, armR: 0.15, armLX: 0.1, armRX: 1.3, elbowR: 2.3, headX: 0.34, leanX: 0.12 },
    { d: 0.35, armR: -0.2, armRX: 0.3, elbowR: 0.8, headX: 0.02, leanX: 0 },
    { d: 0.35, armL: 0.2, armLX: 1.15, elbowL: 0.35, headX: -0.05, headY: 0.45, leanZ: 0.05 },
    { d: 0.35, armL: 0.2, armLX: 1.15, elbowL: 0.35, headY: -0.5, leanZ: -0.05 },
    { d: 0.4, armL: 0.15, armLX: 0.1, elbowL: 0.25, headY: 0, headX: 0.02 },
    { d: 0.4 },
  ],

  // EMERALD ACE — "the swing": coils away, cuts a big diagonal, nearly topples,
  // catches it, and ends with the fist that the kingdom forgot.
  heroic: [
    { d: 0.5, turn: -0.35, leanZ: -0.05, armR: -0.7, armRX: 0.4, elbowR: 0.8, headY: 0.2 },
    { d: 0.3, turn: -0.45, leanZ: -0.08, armR: -1.0, armRX: 0.2, elbowR: 1.2, headY: 0.25 },
    { d: 0.28, turn: 0.35, armR: -1.6, armRX: 0.9, elbowR: 0.3, leanZ: 0.12, headY: -0.2 },
    { d: 0.18, turn: 0.45, armR: -1.7, armRX: 1.15, elbowR: 0.2, leanZ: 0.2, y: 0 },
    { d: 0.25, turn: 0.3, armR: -1.4, armRX: 0.8, elbowR: 0.5, leanZ: 0.08, y: 0.01 },
    { d: 0.35, turn: 0.15, armR: -2.6, armRX: 0.1, elbowR: 0.15, armL: 0.25, armLX: 0.3, elbowL: 0.5, headX: -0.2, headY: 0.2, leanX: -0.1 },
    { d: 0.5, turn: 0.1, armR: -2.62, armRX: 0.05, elbowR: 0.1, armL: 0.25, armLX: 0.3, elbowL: 0.5, headX: -0.22, leanX: -0.1 },
    { d: 0.45, turn: 0 },
    { d: 0.4 },
  ],

  // VIPER VALE — "the exit": drops low, checks both ways, vaults off a hip
  // twist, lands on soft knees and points at the way out.
  viper: [
    { d: 0.35, y: 0, squash: 0.06, leanX: 0.3, armL: 0.25, armR: -0.25, armLX: 0.5, armRX: 0.5, elbowL: 1.2, elbowR: 1.2, headX: 0.1 },
    { d: 0.3, headY: -0.6, leanZ: -0.06 },
    { d: 0.3, headY: 0.6, leanZ: 0.06 },
    { d: 0.3, turn: -0.45, y: 0.02, squash: 0, leanX: 0.15, armL: 0.6, armR: -0.9, armLX: 0.8, armRX: 0.3, elbowL: 1.4, elbowR: 1.0, headY: -0.3 },
    { d: 0.3, turn: -0.75, y: 0.06, armL: 0.9, armR: -1.3, armLX: 0.4, armRX: 0.5, headY: -0.2 },
    { d: 0.3, turn: -0.4, y: 0, squash: 0.07, leanX: 0.28, armL: 0.3, armR: -0.3, armLX: 0.7, armRX: 0.7, elbowL: 1.5, elbowR: 1.5, headX: 0.15 },
    { d: 0.35, turn: 0, y: 0, squash: 0, leanX: 0.05, armR: -1.15, armRX: 0.9, elbowR: 0.25, headY: 0.35 },
    { d: 0.5, armR: -1.12, armRX: 0.88, elbowR: 0.3, headY: 0.3 },
    { d: 0.45 },
  ],

  // JUNGLE JINX — "the dance": two bounces with the arms up, a full spinning
  // hop that lands hard, then the cheeky point she always ends on.
  jinx: [
    { d: 0.35, armL: 0.9, armR: -0.9, armLX: 0.2, armRX: 0.2, elbowL: 0.6, elbowR: 0.6, leanZ: 0.16, headZ: 0.12, headY: -0.25, y: 0.01 },
    { d: 0.3, armL: 0.2, armR: -1.3, armLX: 0.3, armRX: 0.2, elbowR: 0.5, leanZ: -0.16, headZ: -0.12, headY: 0.25, y: 0.01 },
    { d: 0.3, armL: 1.3, armR: -0.2, armLX: 0.2, armRX: 0.3, elbowL: 0.5, leanZ: 0.16, headZ: 0.12, headY: -0.25, y: 0.01 },
    { d: 0.4, turn: 1.4, y: 0.08, armL: 1.6, armR: -1.6, armLX: 0.2, armRX: 0.2, elbowL: 0.4, elbowR: 0.4, headX: -0.05 },
    { d: 0.35, turn: 3.4, y: 0.1, armL: 1.7, armR: -1.7, elbowL: 0.3, elbowR: 0.3 },
    { d: 0.35, turn: 5.6, y: 0.07, armL: 1.2, armR: -1.2, elbowL: 0.5, elbowR: 0.5 },
    { d: 0.3, turn: 6.283, y: 0, squash: 0.08, leanX: 0.2, armL: 0.5, armR: -0.5, armLX: 0.6, armRX: 0.6, elbowL: 1.2, elbowR: 1.2, headX: 0.1 },
    { d: 0.35, turn: 6.283, y: 0, squash: 0, armR: -0.4, armRX: 1.3, elbowR: 0.4, headY: 0.35, headZ: 0.1 },
    { d: 0.5, turn: 6.283, armR: -0.4, armRX: 1.25, elbowR: 0.45, headY: 0.3, headZ: 0.08 },
    { d: 0.4, turn: 6.283 },
  ],

  // JACK CRASH — "ready": cracks the knuckles, rolls the shoulders, points at
  // himself and folds his arms. He has done this before. He has never landed.
  jack: [
    { d: 0.4, armL: 0.12, armR: -0.12, armLX: 1.15, armRX: 1.15, elbowL: 1.9, elbowR: 1.9, leanX: 0.1, headX: 0.14 },
    { d: 0.2, armL: 0.08, armR: -0.08, armLX: 1.1, armRX: 1.1, elbowL: 2.0, elbowR: 2.0, leanX: 0.14, headX: 0.18 },
    { d: 0.22, armL: 0.12, armR: -0.12, armLX: 1.18, armRX: 1.18, elbowL: 1.85, elbowR: 1.85, leanX: 0.08, headX: 0.12 },
    { d: 0.35, armL: 0.3, armR: -0.3, armLX: 0.1, armRX: 0.1, elbowL: 0.4, elbowR: 0.4, leanX: 0, headX: -0.1, headY: 0.4 },
    { d: 0.35, armR: -0.55, armRX: 1.1, elbowR: 1.5, headY: 0.3, headX: -0.05 },
    { d: 0.4, armR: -0.3, armRX: 1.15, elbowR: 1.7, armL: 0.3, armLX: 0.2, elbowL: 0.5, headY: 0.18, headX: -0.05 },
    { d: 0.55, armR: -0.31, armRX: 1.16, elbowR: 1.72, armL: 0.3, armLX: 0.21, elbowL: 0.51, headY: 0.22, headX: -0.04, leanZ: -0.02 },
    { d: 0.4 },
  ],

  // RIOT REX — "the flip": crouch, launch, one full backflip with the arms
  // tucked, a land that eats the impact, horns up, two headbangs, hold.
  riot: [
    { d: 0.45, y: 0, squash: 0.08, leanX: 0.24, armL: 0.2, armR: -0.2, armLX: 0.3, armRX: 0.3, elbowL: 0.6, elbowR: 0.6, headX: 0.15 },
    { d: 0.15, y: 0, squash: 0.1, leanX: 0.3, armL: 0.2, armR: -0.2, armLX: 0.3, armRX: 0.3, elbowL: 0.6, elbowR: 0.6, headX: 0.2 },
    { d: 0.2, y: 0.2, squash: 0, leanX: -0.15, armL: 0.5, armR: -0.5, armLX: 0.6, armRX: 0.6, elbowL: 1.7, elbowR: 1.7, headX: -0.15, flip: 0.4, ease: 'linear' },
    { d: 0.2, y: 0.24, flip: 2.0, armL: 0.35, armR: -0.35, armLX: 0.8, armRX: 0.8, elbowL: 2.0, elbowR: 2.0, headX: 0.1, leanX: 0.1, ease: 'linear' },
    { d: 0.2, y: 0.2, flip: 3.9, armL: 0.35, armR: -0.35, armLX: 0.8, armRX: 0.8, elbowL: 2.0, elbowR: 2.0, headX: 0.15, leanX: 0.1, ease: 'linear' },
    { d: 0.2, y: 0.08, flip: 5.7, armL: 0.4, armR: -0.4, armLX: 0.5, armRX: 0.5, elbowL: 1.4, elbowR: 1.4, headX: 0.05, ease: 'linear' },
    { d: 0.22, y: 0, squash: 0.1, flip: 6.283, leanX: 0.25, armL: 0.7, armR: -0.7, armLX: 0.4, armRX: 0.4, elbowL: 0.5, elbowR: 0.5, headX: 0.18 },
    { d: 0.3, y: 0, squash: 0, flip: 6.283, leanX: 0.05, armL: 0.6, armR: -0.6, armLX: 0.2, armRX: 0.2, elbowL: 0.4, elbowR: 0.4, headX: -0.05, headY: 0.2 },
    { d: 0.25, flip: 6.283, armL: 2.45, armR: -2.45, armLX: 0.15, armRX: 0.15, elbowL: 0.6, elbowR: 0.6, headX: 0.55, leanX: 0.12 },
    { d: 0.22, flip: 6.283, armL: 2.45, armR: -2.45, armLX: 0.15, armRX: 0.15, elbowL: 0.62, elbowR: 0.62, headX: -0.28, leanX: -0.06 },
    { d: 0.5, flip: 6.283, armL: 2.4, armR: -2.4, armLX: 0.15, armRX: 0.15, elbowL: 0.55, elbowR: 0.55, headX: -0.12, headY: 0.15 },
    { d: 0.45, flip: 6.283 },
  ],

  // CRASH NURSE — "the check-up": reads the clipboard, double-takes at you,
  // takes your pulse, and gives the smile that is somehow worse.
  nurse: [
    { d: 0.45, armL: 0.18, armLX: 1.15, elbowL: 1.8, headX: 0.32, leanX: 0.06 },
    { d: 0.3, armL: 0.18, armLX: 1.15, elbowL: 1.8, headX: 0.4, headY: 0.12, leanX: 0.06 },
    { d: 0.3, armL: 0.18, armLX: 1.15, elbowL: 1.8, headX: 0.38, headY: -0.12, leanX: 0.06 },
    { d: 0.22, armL: 0.4, armR: -0.4, armLX: 0.7, armRX: 0.7, elbowL: 1.2, elbowR: 1.2, headX: -0.15, headY: 0, headZ: 0.05, leanX: -0.1 },
    { d: 0.3, armR: 0.24, armRX: 1.15, elbowR: 2.2, armL: 0.15, armLX: 1.2, elbowL: 2.0, headX: 0.28, headZ: 0.05, headY: 0, leanX: 0.1 },
    { d: 0.3, armR: -0.4, armRX: 1.0, elbowR: 2.0, armL: 0.25, armLX: 0.85, elbowL: 1.5, headX: 0.1, headY: 0.35, headZ: -0.08, leanX: 0.1 },
    { d: 0.4, armL: 0.2, armR: -0.2, armLX: 0.3, armRX: 0.3, elbowL: 0.5, elbowR: 0.5, headY: 0.3, headX: 0.02, headZ: -0.06 },
    { d: 0.5, armL: 0.2, armR: -0.2, armLX: 0.3, armRX: 0.3, elbowL: 0.5, elbowR: 0.5, headY: 0.25, headX: 0.02, headZ: -0.05 },
    { d: 0.4 },
  ],

  // MIDNIGHT MERCY — "the exit": turns her back, looks over the shoulder,
  // touches the collar, turns square, folds her arms and lets the chin drop.
  mercy: [
    { d: 0.6, turn: -0.3, leanX: 0.05, armL: 0.15, armR: -0.15, elbowL: 0.3, elbowR: 0.3, headY: -0.15 },
    { d: 0.4, turn: -0.55, headY: -0.55, leanZ: -0.04, armL: 0.15, armR: -0.15, elbowL: 0.3, elbowR: 0.3 },
    { d: 0.4, turn: -0.6, headY: -0.8, headX: -0.1, armR: -0.25, armRX: 0.95, elbowR: 1.9 },
    { d: 0.4, turn: -0.6, headY: -0.85, headX: -0.12, armR: -0.3, armRX: 0.7, elbowR: 1.4 },
    { d: 0.45, turn: -0.1, headY: -0.2, headX: 0.05, armL: 0.2, armR: -0.2, armLX: 0.6, armRX: 0.6, elbowL: 1.7, elbowR: 1.7 },
    { d: 0.5, turn: 0, armL: 0.36, armR: -0.3, armLX: 0.86, armRX: 0.76, elbowL: 2.12, elbowR: 1.77, headX: 0.08, headY: 0.05, leanZ: 0.02 },
    { d: 0.6, turn: 0, armL: 0.37, armR: -0.31, armLX: 0.87, armRX: 0.77, elbowL: 2.13, elbowR: 1.78, headX: 0.07, headY: 0.09, headZ: 0.03, leanZ: 0.025 },
    { d: 0.45 },
  ],

  // BONEHEAD — "the head": rattles, loses the head sideways, panics, catches it
  // with both hands, straightens up and apologises with a small bow.
  bone: [
    { d: 0.2, armL: 0.85, armR: -0.25, armLX: 0.2, armRX: 0.3, elbowL: 0.3, headZ: -0.2, leanZ: -0.06 },
    { d: 0.16, armL: 0.25, armR: -0.85, armLX: 0.3, armRX: 0.2, elbowR: 0.3, headZ: 0.2, leanZ: 0.06 },
    { d: 0.16, armL: 0.85, armR: -0.25, armLX: 0.2, armRX: 0.3, elbowL: 0.3, headZ: -0.22, leanZ: -0.06 },
    { d: 0.3, armL: 0.55, armR: -0.55, armLX: 0.35, armRX: 0.35, elbowL: 0.5, elbowR: 0.5, headZ: 0.6, headX: 0.2, leanZ: 0.12 },
    { d: 0.25, armL: 0.9, armR: -0.9, armLX: 0.4, armRX: 0.4, elbowL: 0.8, elbowR: 0.8, headZ: 0.72, headX: 0.25, leanZ: 0.16, y: 0 },
    { d: 0.3, armL: 0.2, armR: -0.2, armLX: 1.3, armRX: 1.3, elbowL: 2.25, elbowR: 2.25, headZ: 0.12, headX: -0.05, leanZ: 0.02 },
    { d: 0.35, armL: 0.18, armR: -0.18, armLX: 0.15, armRX: 0.15, elbowL: 0.4, elbowR: 0.4, headX: 0.05, headZ: 0 },
    { d: 0.4, armL: 0.15, armR: -0.15, leanX: 0.3, headX: 0.3 },
    { d: 0.5, armL: 0.15, armR: -0.15, leanX: 0.15, headX: 0.15 },
    { d: 0.4 },
  ],

  // CAPTAIN CATASTROPHE — "the horizon": spyglass up, a long look, then the
  // huge loose "ahoy" sweep that has sunk two ships and one dinghy.
  captain: [
    { d: 0.4, leanX: -0.05, armR: -0.35, armRX: 1.15, elbowR: 2.1, headX: -0.06, headY: 0.2 },
    { d: 0.35, armR: -0.35, armRX: 1.15, elbowR: 2.1, headY: 0.35, headX: -0.06 },
    { d: 0.35, armR: -0.35, armRX: 1.15, elbowR: 2.1, headY: -0.2, headX: -0.06 },
    { d: 0.3, armR: -0.25, armRX: 0.7, elbowR: 1.2, headY: 0.1, headX: 0, leanX: 0.02 },
    { d: 0.35, armL: 1.5, armLX: 0.15, elbowL: 0.2, headY: -0.3, leanZ: 0.12, x: 0.09, armR: -0.2, armRX: 0.2, elbowR: 0.3 },
    { d: 0.35, armL: 1.5, armLX: 0.2, elbowL: 0.3, headY: 0.35, leanZ: -0.1, x: 0.05, armR: -0.2, armRX: 0.2, elbowR: 0.3 },
    { d: 0.4, armR: -0.2, armRX: 0.45, elbowR: 1.1, armL: 0.2, armLX: 0.42, elbowL: 1.05, headX: -0.06, leanX: -0.06, x: 0, headY: 0.08, leanZ: 0.03 },
    { d: 0.55, armR: -0.21, armRX: 0.46, elbowR: 1.12, armL: 0.21, armLX: 0.43, elbowL: 1.07, headX: -0.1, leanX: -0.08, headY: 0.12, headZ: 0.02 },
    { d: 0.45 },
  ],

  // THE 9-TO-5ER — "the watch": straightens the tie, checks the time twice,
  // sighs his whole body out, then does it anyway.
  office: [
    { d: 0.4, armL: 0.15, armR: -0.15, armLX: 1.0, armRX: 1.0, elbowL: 1.6, elbowR: 1.6, headX: 0.14 },
    { d: 0.2, armL: 0.12, armR: -0.12, armLX: 1.1, armRX: 1.1, elbowL: 1.7, elbowR: 1.7, headX: 0.16 },
    { d: 0.35, armL: 0.12, armLX: 1.05, elbowL: 1.95, headY: -0.22, headX: 0.3, leanX: 0.05 },
    { d: 0.3, armL: 0.12, armLX: 1.02, elbowL: 1.8, headY: -0.2, headX: 0.32, leanX: 0.05 },
    { d: 0.25, armL: 0.12, armLX: 1.06, elbowL: 2.0, headY: -0.18, headX: 0.3, leanX: 0.05 },
    { d: 0.4, armL: 0.1, armR: -0.1, armLX: 0.2, armRX: 0.2, elbowL: 0.3, elbowR: 0.3, leanX: 0.22, headX: 0.4, headZ: 0.05 },
    { d: 0.45, armL: 0.1, armR: -0.1, armLX: 0.2, armRX: 0.2, elbowL: 0.3, elbowR: 0.3, leanX: 0.24, headX: 0.42, headZ: 0.06 },
    { d: 0.35, armL: 0.3, armR: -0.3, armLX: 0.3, armRX: 0.3, elbowL: 0.9, elbowR: 0.9, leanX: 0.08, headX: 0.12, headZ: 0 },
    { d: 0.4 },
  ],

  // THROTTLE — "the rev": taps the helmet, twists the throttle twice, leans
  // into a corner that is not there, and straightens up with a wobble.
  racing: [
    { d: 0.35, armR: 0.45, armRX: 1.15, elbowR: 2.45, headX: 0.06, headY: 0.08 },
    { d: 0.22, armR: 0.47, armRX: 1.18, elbowR: 2.45, headX: 0.12, headY: 0.08 },
    { d: 0.3, armR: -0.3, armRX: 1.2, elbowR: 1.5, leanX: 0.15, headX: 0.05 },
    { d: 0.16, armR: -0.32, armRX: 1.3, elbowR: 1.65, leanX: 0.18, ease: 'linear' },
    { d: 0.16, armR: -0.28, armRX: 1.15, elbowR: 1.4, leanX: 0.16, ease: 'linear' },
    { d: 0.35, roll: -0.16, turn: 0.5, leanZ: -0.12, armL: 0.8, armLX: 0.2, elbowL: 0.3, armR: -0.4, headZ: -0.08, headY: 0.3 },
    { d: 0.3, roll: 0.04, turn: 0.1, leanZ: 0.03, armL: 0.2, armR: -0.2, elbowL: 0.3, elbowR: 0.3, headY: 0 },
    { d: 0.4, roll: 0, turn: 0, leanZ: 0, leanX: -0.03, headX: -0.02 },
    { d: 0.4, roll: 0, turn: 0, leanX: -0.03, headX: -0.02 },
    { d: 0.4 },
  ],

  // CASTAWAY — "still standing": wobbles, windmills an arm, hops to catch it,
  // then gives the thumbs-up with the arm that is not in a cast.
  cast: [
    { d: 0.3, leanZ: 0.16, headZ: 0.1, armL: 0.6, armR: -0.4, armLX: 0.2, armRX: 0.2, elbowL: 0.3, elbowR: 0.3, y: 0 },
    { d: 0.25, leanZ: -0.2, headZ: -0.12, armL: 0.4, armR: -0.9, armLX: 0.2, armRX: 0.2, elbowL: 0.3, elbowR: 0.3, y: 0 },
    { d: 0.22, leanZ: 0.26, headZ: 0.16, armL: 1.2, armR: -0.3, armLX: 0.2, armRX: 0.2, elbowL: 0.3, elbowR: 0.3, y: 0 },
    { d: 0.2, leanZ: -0.06, headZ: 0, y: 0.03, armL: 0.4, armR: -0.6, elbowL: 0.4, elbowR: 0.4, headX: -0.05 },
    { d: 0.3, leanZ: 0.03, y: 0, armL: 0.2, armR: -0.2, elbowL: 0.3, elbowR: 0.3, headX: 0.02 },
    { d: 0.35, armR: -0.55, armRX: 1.35, elbowR: 1.5, headX: -0.08, headY: 0.2, headZ: 0.08, armL: 0.15, armLX: 0.1, elbowL: 0.25 },
    { d: 0.4, armR: -0.55, armRX: 1.3, elbowR: 1.45, headX: -0.06, headY: 0.18, headZ: 0.1, armL: 0.15, armLX: 0.1, elbowL: 0.25 },
    { d: 0.5, armR: -0.55, armRX: 1.3, elbowR: 1.45, headX: -0.05, headY: 0.12, headZ: 0.1, armL: 0.15, armLX: 0.1, elbowL: 0.25 },
    { d: 0.4 },
  ],

  // MARISOL VEGA — "the second take": heel taps, turns to the camera, touches
  // her crown shades, winks, parts her hair and holds the pose, then fixes it.
  glamour: [
    { d: 0.28, armL: 0.1, armR: -0.1, headY: -0.2, leanZ: -0.03, turn: 0 },
    { d: 0.24, armL: 0.14, armR: -0.2, headY: -0.35, leanZ: 0.04, turn: -0.25, y: 0.02 },
    { d: 0.30, armL: 0.16, armR: -0.95, armRX: 1.15, elbowR: 2.05, headX: -0.06, headZ: 0.08, turn: -0.45, leanZ: 0.05, y: 0 },
    { d: 0.34, armL: 0.16, armR: -0.95, armRX: 1.15, elbowR: 2.05, headX: -0.08, headZ: 0.12, turn: -0.5, leanZ: 0.06, squash: 0.02 },
    { d: 0.46, armL: 0.5, armR: -0.5, armLX: 1.0, armRX: 1.1, elbowL: 2.2, elbowR: 2.2, headX: 0.08, headY: -0.55, headZ: 0.1, turn: -0.55, leanZ: 0.06, squash: 0 },
    { d: 0.52, armL: 0.52, armR: -0.52, armLX: 1.02, armRX: 1.12, elbowL: 2.24, elbowR: 2.24, headX: 0.1, headY: -0.6, headZ: 0.12, turn: -0.6, leanZ: 0.08, roll: 0.04 },
    { d: 0.44, armL: 0.2, armR: -0.2, armLX: 0.2, armRX: 0.2, elbowL: 0.6, elbowR: 0.6, headY: -0.2, headX: 0.04, turn: -0.2, roll: 0 },
    { d: 0.42 },
  ],

  // VESPER HEX — "now watch me disappear, eventually": presents the card with
  // a lifted brow, turns the wrist, loses the card, slow blink, rueful shrug.
  sparks: [
    { d: 0.20, armL: 1.15, armR: 1.15, elbowL: 1.45, elbowR: 1.45, headY: 0.06, squash: 0.02 },
    { d: 0.18, armL: 0.95, armR: 0.95, elbowL: 1.60, elbowR: 1.60, headY: -0.05, squash: 0.03, ease: 'snap' },
    { d: 0.20, armL: 1.20, armR: 1.20, elbowL: 1.40, elbowR: 1.40, headY: 0.06, y: 0.02, ease: 'snap' },
    { d: 0.30, armL: 2.35, armR: 2.35, elbowL: 0.15, elbowR: 0.15, headX: -0.10, y: 0.11, leanX: -0.03 },
    { d: 0.26, armL: 2.30, armR: 1.05, armRX: 0.5, elbowR: 1.30, headY: -0.40, headZ: 0.10, y: 0.05 },
    { d: 0.24, armL: 2.25, armR: 1.30, elbowL: 0.20, elbowR: 1.00, headY: 0.36, headZ: -0.05, y: 0.04 },
    { d: 0.28, armL: 2.20, armR: 2.20, elbowL: 0.20, elbowR: 0.20, headY: 0.0, squash: 0.06, leanZ: 0.05 },
    { d: 0.22, armL: 1.20, armR: 1.20, elbowL: 1.10, elbowR: 1.10, headY: 0.05, squash: 0.02 },
    { d: 0.24 },
  ],
  hexed: [
    { d: 0.30, armL: 0.1, armR: -0.2, armRX: 1.25, elbowR: 2.05, headY: -0.12, headX: 0.04, leanZ: -0.03, turn: 0.1 },
    { d: 0.28, armL: 0.14, armR: -0.32, armRX: 1.32, elbowR: 2.1, headY: 0.05, headX: 0.06, headZ: 0.1, leanZ: 0.04, y: 0.015 },
    { d: 0.26, armL: 0.12, armR: -0.2, armRX: 1.2, elbowR: 1.9, headY: 0.0, headX: -0.04, headZ: -0.08, turn: -0.18, leanZ: 0.05 },
    { d: 0.30, armL: 0.16, armR: -0.95, armRX: 1.15, elbowR: 2.05, headX: 0.06, headZ: 0.14, turn: -0.05, leanZ: 0.06, squash: 0.02 },
    { d: 0.32, armL: 0.16, armR: -0.95, armRX: 1.15, elbowR: 2.05, headX: 0.08, headZ: 0.16, turn: 0.0, leanZ: 0.07, squash: 0 },
    { d: 0.40, armL: 0.3, armR: -0.45, armRX: 0.9, elbowR: 1.3, headY: -0.22, headZ: 0.08, turn: -0.1, leanZ: 0.04, roll: 0.03 },
    { d: 0.42 },
  ],

  // VACATION DISASTER — "the selfie": camera up, peace sign, a turn for the
  // better angle, then the wave that says the holiday is going fine.
  selfie: [
    { d: 0.35, armR: -0.35, armRX: 1.35, elbowR: 1.95, headX: -0.08, headY: 0.15 },
    { d: 0.3, armR: -0.35, armRX: 1.35, elbowR: 1.95, armL: 0.55, armLX: 0.9, elbowL: 1.6, headX: -0.06, headY: 0.05, headZ: 0.12 },
    { d: 0.3, armR: -0.3, armRX: 1.4, elbowR: 2.0, armL: 0.55, armLX: 0.9, elbowL: 1.6, headY: 0.5, headZ: -0.12, leanZ: -0.06 },
    { d: 0.25, armR: -0.3, armRX: 1.4, elbowR: 2.0, armL: 0.55, armLX: 0.9, elbowL: 1.6, headY: 0.45, headZ: -0.1, leanZ: -0.05, y: 0.01 },
    { d: 0.35, armL: 0.5, armLX: 0.5, elbowL: 1.0, armR: -0.25, armRX: 1.0, elbowR: 1.2, leanZ: 0.06, headY: 0.2, headZ: 0, y: 0 },
    { d: 0.35, armL: 0.3, armLX: 1.15, elbowL: 2.3, headY: -0.15, headZ: 0.06, leanZ: 0.04, armR: -0.2, armRX: 0.3, elbowR: 0.4 },
    { d: 0.5, armL: 0.31, armLX: 1.16, elbowL: 2.32, headY: -0.12, headZ: 0.08, armR: -0.2, armRX: 0.3, elbowR: 0.4 },
    { d: 0.4 },
  ],

  // VOLUME 2 — ZINA TORQUE: wipes her hands, checks the wrench, spins it and
  // gives the camera a cocky salute. Used only by the procedural fallback;
  // the supplied GLB plays its own embedded Showtime clip in the menu.
  torque: [
    { d: 0.40, armR: -0.50, armRX: 0.35, elbowR: 0.90, headY: -0.15, leanZ: 0.04, armL: 0.22, elbowL: 0.55 },
    { d: 0.35, armR: -0.85, armRX: 0.55, elbowR: 1.20, headY: -0.25, leanZ: 0.06, armL: 0.26, elbowL: 0.60 },
    { d: 0.40, armR: -0.40, armRX: 0.15, elbowR: 0.55, headY: 0.20, leanX: 0.05, armL: 0.25, elbowL: 0.45 },
    { d: 0.45, armR: -0.70, armRX: 0.30, elbowR: 0.85, headY: 0.30, leanZ: -0.05, armL: 0.30, elbowL: 0.50 },
    { d: 0.40, armR: -0.20, armRX: 0.05, elbowR: 0.25, headY: 0.0, armL: 0.08, elbowL: 0.20 },
    { d: 0.35 },
  ],

  // VOLUME 2 — INÊS MARÉ: sweeps both arms up for a dive, drops into a light
  // landing crouch, then waves off the applause.
  dive: [
    { d: 0.40, armL: 1.25, armR: -1.25, armLX: 0.20, armRX: 0.20, elbowL: 0.15, elbowR: 0.15, headX: -0.10, y: 0.06 },
    { d: 0.40, armL: 1.70, armR: -1.70, armLX: 0.35, armRX: 0.35, elbowL: 0.25, elbowR: 0.25, headX: -0.20, leanX: -0.04, y: 0.12 },
    { d: 0.40, armL: 0.35, armR: -0.35, armLX: 0.20, armRX: 0.20, elbowL: 0.80, elbowR: 0.80, headY: 0.25, leanX: 0.08, y: 0 },
    { d: 0.40, armL: 0.20, armR: -0.70, armLX: 0.10, armRX: 0.40, elbowL: 0.40, elbowR: 1.10, headY: -0.20, leanX: 0.04 },
    { d: 0.40, armL: 0.10, armR: -0.20, elbowL: 0.20, elbowR: 0.30, headY: 0 },
    { d: 0.30 },
  ],

  // VOLUME 2 — RUBY ENCORE: lifts an imaginary mic, belts a high note, spins
  // a full turn and lands a stage bow.
  encore: [
    { d: 0.40, armR: -1.35, armRX: 0.55, elbowR: 1.75, headX: 0.05, headY: -0.15, leanZ: 0.04 },
    { d: 0.45, armR: -1.45, armRX: 0.65, elbowR: 1.90, armL: 0.45, armLX: 0.20, elbowL: 0.70, headX: -0.08, turn: 0.30, y: 0.04 },
    { d: 0.50, armR: -1.00, armRX: 0.35, elbowR: 1.20, armL: 1.10, armLX: 0.30, elbowL: 0.50, turn: 2.20, y: 0.08 },
    { d: 0.55, armR: -0.40, armRX: 0.15, elbowR: 0.50, armL: 0.80, armLX: 0.20, elbowL: 0.40, turn: 4.80, y: 0.04 },
    { d: 0.45, armL: 0.45, armR: -0.45, armLX: 0.15, armRX: 0.15, elbowL: 0.60, elbowR: 0.60, headX: 0.20, leanX: 0.18, turn: 6.283185307179586 },
    { d: 0.35, turn: 6.283185307179586, headX: 0.10, leanX: 0.05 },
    { d: 0.30, turn: 6.283185307179586 },
  ],
};

/*
 * The same sixteen characters in motion outside the gallery. Each entry tunes
 * the shared systems so nobody flies, lands, reacts or celebrates like anyone
 * else:
 *   launch      offsets added to the sling loading pose
 *   flight      multipliers/offsets for the airborne pose servo
 *   impact      how a collision curls, twists and tumbles the limbs
 *   landing     the bounce and flop a hard landing kicks into the limbs
 *   celebrate   the signature cheer (kind) and its force
 */
export const CHARACTER_MOVES = {
  noah: {
    launch: { armZ: 0.04, crouch: 1.0 },
    flight: { spread: 1.0, lift: 0, legSpread: 1.0, knee: 0, flutter: 1.0 },
    impact: { curl: 1.0, twist: 1.0, tumble: 1.0 },
    landing: { flop: 0.5, kick: 0.5, roll: 0.1 },
    celebrate: { kind: 'bothArms', power: 0.9 },
  },
  startup: {
    launch: { crouch: 0.72, knee: -0.08, armZ: -0.06, head: 0.02, lean: 0.03 },
    flight: { spread: 0.68, lift: -0.08, elbowBend: -0.32, knee: -0.22, armSwing: 0, legKick: 0, flutter: 0.22, sweep: 0.12 },
    impact: { curl: 0.45, arm: 0.55, leg: 0.55, head: 0.7, twist: 0.3, tumble: 1.35, bias: 0 },
    landing: { flop: 0.15, kick: 0.1, roll: 0, stiff: true },
    celebrate: { kind: 'robot', power: 0.85 },
  },
  drifter: {
    launch: { crouch: 1.08, armL: 0.18, legSpread: 0.16, lean: -0.03, head: -0.05 },
    flight: { spread: 1.14, lift: 0.08, sweep: 0.18, legSpread: 1.12, knee: 0.18, armSwing: 0.12, flutter: 0.85 },
    impact: { curl: 0.9, arm: 0.85, leg: 0.8, twist: 1.25, bias: 0.45, tumble: 0.95 },
    landing: { flop: 0.7, kick: 0.55, roll: 0.5, side: 1 },
    celebrate: { kind: 'strut', power: 0.85 },
  },
  heroic: {
    launch: { crouch: 0.85, armZ: 0.1, armL: 0.05, armR: 0.05, head: 0.08, lean: 0.04, legSpread: 0.06 },
    flight: { spread: 0.94, lift: 0.14, legSpread: 0.78, knee: -0.16, sweep: -0.12, headUp: 0.2, flutter: 0.65 },
    impact: { curl: 0.75, tumble: 0.8, twist: 0.6, head: 0.8, bias: -0.2 },
    landing: { flop: 0.45, kick: 0.35, roll: 0.1, chest: true },
    celebrate: { kind: 'salute', power: 1.0 },
  },
  viper: {
    launch: { crouch: 1.32, knee: 0.18, armL: 0.16, armR: -0.06, legSpread: 0.22, head: 0.04, lean: -0.05 },
    flight: { spread: 0.78, lift: 0.04, elbowBend: 0.5, knee: 0.62, legSpread: 0.68, armSwing: 0.14, flutter: 0.75 },
    impact: { curl: 1.25, arm: 1.1, leg: 1.15, head: 0.9, twist: 0.8, bias: 0 },
    landing: { flop: 0.35, kick: 0.95, roll: 0.25, tuck: true },
    celebrate: { kind: 'fistPump', power: 1.0 },
  },
  jinx: {
    launch: { crouch: 1.12, knee: 0.14, armZ: 0.12, legSpread: 0.26, head: -0.08, headX: 0.08 },
    flight: { spread: 1.26, lift: 0.1, legSpread: 0.92, knee: 0.32, armSwing: 0.3, legKick: 0.42, flutter: 1.15, spin: 1.32 },
    impact: { curl: 1.1, twist: 1.65, bias: 0.7, tumble: 1.25, arm: 1.2, leg: 1.1 },
    landing: { flop: 0.85, kick: 0.85, roll: 0.2, spring: 1.4 },
    celebrate: { kind: 'spin', power: 1.05 },
  },
  jack: {
    launch: { crouch: 1.0, armR: 0.16, armL: -0.04, legSpread: 0.2, head: 0.03, lean: 0.03, knee: 0.08 },
    flight: { spread: 0.98, lift: 0.06, asymL: 0.22, asymR: -0.18, legSpread: 1.22, knee: 0.2, sweep: 0.15, armSwing: 0.1, flutter: 0.8 },
    impact: { curl: 0.95, twist: 1.1, bias: 0.5, tumble: 1.05, arm: 1.0, leg: 0.95 },
    landing: { flop: 0.6, kick: 0.6, roll: 0.65, side: 1 },
    celebrate: { kind: 'fistPump', power: 1.1 },
  },
  riot: {
    launch: { crouch: 1.2, knee: 0.12, armZ: 0.16, armL: 0.08, armR: 0.08, legSpread: 0.32, head: 0.06, lean: -0.02 },
    flight: { spread: 1.14, lift: -0.1, elbowBend: 0.38, legSpread: 1.32, knee: 0.1, sweep: 0.3, flutter: 0.5 },
    impact: { curl: 0.65, arm: 0.8, leg: 0.75, head: 0.65, twist: 0.7, tumble: 1.5, bias: 0.2 },
    landing: { flop: 0.8, kick: 0.25, roll: 0, weight: 1.5 },
    celebrate: { kind: 'flex', power: 1.25 },
  },
  nurse: {
    launch: { crouch: 0.92, knee: -0.04, armZ: -0.04, legSpread: -0.04, head: 0.06, lean: 0.02 },
    flight: { spread: 0.72, lift: 0.05, elbowBend: -0.1, knee: 0.38, legSpread: 0.62, headUp: 0.22, flutter: 0.55 },
    impact: { curl: 0.85, head: 1.45, arm: 0.9, leg: 0.85, twist: 0.75, tumble: 0.8 },
    landing: { flop: 0.3, kick: 0.35, roll: 0, protect: true },
    celebrate: { kind: 'clipboard', power: 0.95 },
  },
  mercy: {
    launch: { crouch: 0.65, knee: -0.1, armZ: 0.06, legSpread: -0.1, head: 0.1, lean: 0.05 },
    flight: { spread: 0.86, lift: 0.22, legSpread: 0.54, knee: 0.3, sweep: -0.14, asymR: 0.16, flutter: 0.36, spin: 0.8 },
    impact: { curl: 0.55, arm: 0.6, leg: 0.65, head: 0.9, twist: 0.5, tumble: 0.65, bias: -0.3 },
    landing: { flop: 0.32, kick: 0.22, roll: 0.15, graceful: true },
    celebrate: { kind: 'regal', power: 0.8 },
  },
  bone: {
    launch: { crouch: 0.86, knee: 0.04, armZ: 0.08, armL: -0.1, armR: 0.1, head: 0.16, lean: 0.05, legSpread: 0.1 },
    flight: { spread: 1.06, lift: 0.02, legSpread: 1.1, knee: 0.24, armSwing: 0.36, legKick: 0.4, asymL: 0.1, asymR: -0.1, flutter: 1.2, spin: 1.2 },
    impact: { curl: 1.45, arm: 1.5, leg: 1.4, head: 1.55, twist: 1.2, bias: 0.35, tumble: 1.0 },
    landing: { flop: 1.25, kick: 1.1, roll: 0.3, rattle: true },
    celebrate: { kind: 'bow', power: 0.95 },
  },
  captain: {
    launch: { crouch: 0.95, armZ: 0.14, armL: 0.06, armR: 0.06, legSpread: 0.2, head: 0.08, lean: 0.02 },
    flight: { spread: 1.22, lift: 0.08, legSpread: 0.86, knee: 0.06, sweep: -0.1, elbowBend: 0.12, flutter: 0.6 },
    impact: { curl: 0.7, arm: 0.9, leg: 0.8, head: 0.85, twist: 0.65, tumble: 0.9, bias: -0.15 },
    landing: { flop: 0.5, kick: 0.2, roll: 0, brace: true },
    celebrate: { kind: 'salute', power: 0.95 },
  },
  office: {
    launch: { crouch: 0.9, knee: 0.06, armL: -0.08, armR: 0.04, legSpread: 0.04, head: -0.1, lean: 0.05 },
    flight: { spread: 0.95, lift: -0.02, legSpread: 0.88, knee: 0.42, armSwing: 0.24, legKick: 0.26, headUp: -0.18, flutter: 0.85 },
    impact: { curl: 1.15, arm: 0.85, leg: 1.05, head: 1.1, twist: 0.9, tumble: 0.9, bias: 0.25 },
    landing: { flop: 0.55, kick: 0.45, roll: 0.2, briefcase: true },
    celebrate: { kind: 'briefcase', power: 0.85 },
  },
  racing: {
    launch: { crouch: 1.28, knee: 0.2, armZ: -0.08, armL: 0.05, armR: 0.05, legSpread: 0.06, head: -0.12, lean: 0.06 },
    flight: { spread: 0.7, lift: -0.04, sweep: 0.34, legSpread: 0.55, knee: -0.12, elbowBend: 0.15, flutter: 0.55 },
    impact: { curl: 1.0, arm: 0.8, leg: 1.0, head: 0.7, twist: 1.25, bias: 0.35, tumble: 1.3 },
    landing: { flop: 0.3, kick: 0.7, roll: 0.75, tuck: true },
    celebrate: { kind: 'rev', power: 1.05 },
  },
  cast: {
    launch: { crouch: 0.9, knee: 0.12, armZ: 0.2, armL: 0.22, armR: 0.22, legSpread: 0.18, head: -0.06, lean: -0.09 },
    flight: { spread: 1.16, lift: 0.12, legSpread: 1.05, knee: 0.48, armSwing: 0.48, legKick: 0.5, flutter: 1.28, spin: 1.38, asymL: 0.1, asymR: -0.08 },
    impact: { curl: 1.3, arm: 1.4, leg: 1.25, head: 1.2, twist: 1.35, bias: 0.6, tumble: 1.2 },
    landing: { flop: 1.15, kick: 1.05, roll: 0.35, rattle: true },
    celebrate: { kind: 'panic', power: 1.1 },
  },
  selfie: {
    launch: { crouch: 0.94, knee: 0.02, armR: 0.26, armZ: -0.06, legSpread: 0.12, head: 0.05, headX: -0.05 },
    flight: { spread: 0.9, lift: 0.08, asymR: 0.34, asymL: -0.1, legSpread: 0.82, knee: 0.34, armSwing: 0.16, flutter: 0.7, sweep: -0.05 },
    impact: { curl: 0.9, arm: 1.05, leg: 0.85, head: 1.15, twist: 1.05, bias: 0.3, tumble: 0.85 },
    landing: { flop: 0.45, kick: 0.4, roll: 0.2, pose: true },
    celebrate: { kind: 'selfie', power: 0.95 },
  },
  glamour: {
    launch: { crouch: 0.88, knee: 0.02, armZ: 0.16, armL: 0.1, armR: 0.14, legSpread: 0.1, head: 0.06, lean: 0.02 },
    flight: { spread: 0.92, lift: 0.1, legSpread: 0.86, knee: 0.12, armSwing: 0.2, flutter: 0.72, sweep: 0.06, spin: 0.9 },
    impact: { curl: 0.85, arm: 0.95, leg: 0.82, head: 1.1, twist: 1.05, bias: 0.25, tumble: 0.9 },
    landing: { flop: 0.5, kick: 0.45, roll: 0.25, pose: true },
    celebrate: { kind: 'strut', power: 0.95 },
  },
  // Simone Sparks: cheerful pep-team bounce with a hand-clap, a high V, a
  // side-eye at her left pom and a landed last beat.
  sparks: {
    launch: { crouch: 0.80, knee: 0.06, armZ: 0.16, armL: 0.10, armR: 0.16, legSpread: 0.07, head: 0.04, lean: 0.01 },
    flight: { spread: 0.84, lift: 0.07, legSpread: 0.80, knee: 0.22, armSwing: 0.18, flutter: 0.44, sweep: 0.05, spin: 1.0 },
    impact: { curl: 0.88, arm: 0.88, leg: 0.84, head: 0.96, twist: 0.96, bias: 0.15, tumble: 0.9 },
    landing: { flop: 0.42, kick: 0.5, roll: 0.45, pose: true },
    celebrate: { kind: 'fistPump', power: 1.0 },
  },
  hexed: {
    launch: { crouch: 0.86, knee: 0.04, armZ: 0.14, armL: 0.08, armR: 0.2, legSpread: 0.08, head: 0.05, lean: 0.01 },
    flight: { spread: 0.84, lift: 0.06, legSpread: 0.8, knee: 0.18, armSwing: 0.16, flutter: 0.68, sweep: 0.04, spin: 1.05 },
    impact: { curl: 0.9, arm: 0.9, leg: 0.85, head: 1.0, twist: 1.0, bias: 0.2, tumble: 0.95 },
    landing: { flop: 0.4, kick: 0.5, roll: 0.4, pose: true },
    celebrate: { kind: 'bow', power: 0.95 },
  },
  // Volume 2: Zina Torque, Inês Maré and Ruby Encore. Same eleven-body flight
  // physics; only the launch, air, impact and landing flavour changes.
  torque: {
    launch: { crouch: 0.92, knee: 0.08, armZ: 0.18, armL: 0.12, armR: 0.16, legSpread: 0.12, head: 0.04, lean: 0.02 },
    flight: { spread: 0.9, lift: 0.08, legSpread: 0.86, knee: 0.24, armSwing: 0.22, flutter: 0.8, sweep: 0.08, spin: 0.95 },
    impact: { curl: 0.95, arm: 1.0, leg: 0.9, head: 1.0, twist: 1.05, bias: 0.22, tumble: 1.0 },
    landing: { flop: 0.5, kick: 0.55, roll: 0.3, pose: true },
    celebrate: { kind: 'fistPump', power: 1.0 },
  },
  dive: {
    launch: { crouch: 0.78, knee: 0.02, armZ: 0.22, armL: 0.18, armR: 0.18, legSpread: 0.08, head: -0.08, lean: -0.04 },
    flight: { spread: 1.04, lift: 0.1, legSpread: 1.0, knee: 0.14, armSwing: 0.14, legKick: 0.3, flutter: 0.62, sweep: -0.04, spin: 1.1 },
    impact: { curl: 0.86, arm: 0.92, leg: 0.86, head: 1.05, twist: 1.0, bias: 0.18, tumble: 0.92 },
    landing: { flop: 0.42, kick: 0.5, roll: 0.35, pose: true },
    celebrate: { kind: 'bothArms', power: 1.0 },
  },
  encore: {
    launch: { crouch: 0.88, knee: 0.04, armZ: 0.14, armL: 0.1, armR: 0.22, legSpread: 0.08, head: 0.05, lean: 0.02 },
    flight: { spread: 0.88, lift: 0.07, legSpread: 0.82, knee: 0.2, armSwing: 0.2, flutter: 0.7, sweep: 0.06, spin: 1.08 },
    impact: { curl: 0.9, arm: 0.95, leg: 0.86, head: 1.02, twist: 1.1, bias: 0.2, tumble: 0.98 },
    landing: { flop: 0.42, kick: 0.48, roll: 0.4, pose: true },
    celebrate: { kind: 'strut', power: 1.0 },
  },
};

export default SEQUENCES;
