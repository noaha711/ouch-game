// Every tuning number lives here. Nothing gameplay-related is hard-coded elsewhere.
export const CONFIG = {
  physics: {
    // A heavier fall than the old -8.0: a shot is a throw, not a hang. The arc
    // peaks sooner and comes down sooner, which is what makes the power curve
    // read as distance instead of as time in the air.
    gravity: -11.5,
    timestep: 1 / 120,      // 120 Hz keeps joints + stacking calm
    maxSubSteps: 4,
    solverIterations: 12,
    contactNaturalFrequency: 30,   // softer contacts: high-speed hits no longer tear joints
    maxCorrectiveVelocity: 4,
  },

  ragdoll: {
    density: 460,          // ~47 kg: shoves props aside instead of pinging off them
    linearDamping: 0.2,    // air drag: a long shot bleeds speed instead of gliding to the fence
    angularDamping: 0.42,  // low enough that a tumble keeps turning all the way down
    // PAIN-style ice: once the body is down it keeps gliding instead of sticking
    // to the surface it hit. "min" means the body's own low friction wins over
    // whatever it is sliding on (asphalt, pavement, shop floor).
    friction: 0.3,
    frictionCombine: 'min',
    restitution: 0.16,     // bodies bounce off the deck, cars and walls instead of thudding flat
    maxLinearSpeed: 55,     // just above the hardest launch: a safety net, not a speed limit
    maxAngularSpeed: 19,   // wild spins are welcome, physics blow-ups are not
    ccd: false,            // CCD fights the joints at 120 Hz; props keep it
    limitScale: 1,         // scales every cone limit (1 = as authored)
    launchJitter: 1.6,
    foldSpin: 5.2,          // rad/s of curl added to the limbs on a hard impact
    flailBase: 0.5,         // flail strength at a walking pace
    flailSpeed: 0.055,      // ...and how much faster flight adds to it
    flailMax: 1.45,
  },

  launch: {
    origin: { x: -10.5, y: 2.6, z: 0 },
    minSpeed: 3.2,         // a short tap is a short hop, right in front of the sling
    // PAIN put a whole district in front of the sling: a full pull has to clear it.
    // 34 m/s at 40 degrees lands ~105 m out, on the street by the far buildings.
    maxSpeed: 38,
    // ...and you can strain past the 100% mark for more, because freedom is the point.
    overReach: 1,          // no over-pull: 100% is the hardest the sling can throw
    overSpeed: 30,
    // The water park is a whole park long, not one city block: the same sling is
    // given a stronger band there, so a full pull can reach the wave pool at the
    // far end instead of dying a third of the way in. Keyed by level id; any
    // level not listed (including downtown) keeps the tuned street throw.
    // the daily arena is one long hall, with a seventeen-metre wheel at the far
    // end: the same sling, given a band that reaches it, so a full pull lands on
    // the face and a half pull lands on the lane in front of it
    // Each level's band is tuned to its own map: a plain full pull has to land
    // inside the fence that level plays in, with room past the last ride. Measured
    // from each sling, that is about 78 m on the street, 153 m in the water park,
    // 213 m in the theme park (the sling stands high on the launch tower at the
    // gate, so the throw is longer: a full pull lands just inside the far fence)
    // and 40 m in the daily arena, where the wheel stands: a shorter shot dies on
    // the lane there.
    levelSpeed: { waterpark: 1.25, daily: 0.62, themepark: 1.35 },
    // The water park's longer throw keeps more of its speed in the air, so a
    // full pull can cross the park; every other level keeps the street drag.
    levelAirDrag: { waterpark: 0.05 },
    // Where each level's sling stands, when it is not the street's own origin.
    // The theme park launches from the top of a tower on its entry court, just
    // inside the main gate and 14 m up: from there the whole round park, all of
    // its lands and the coaster that weaves through it lie in front of the
    // player. One table here, read by main.js and by the launch-envelope test, so
    // the machine and the numbers can never drift apart.
    levelSling: { themepark: { x: -26, y: 14, z: 0 } },
    // Steering the flyer on its way to the wheel.
    //
    // The cap is a budget, not a speed: it is the most the thumb may add to the
    // shot's own velocity, in any direction. That is what makes the control full
    // rather than a nudge - pushing with the shot reaches further down the lane,
    // pushing against it holds the shot short, and both are the same budget spent
    // in opposite directions. The launch itself is never touched, so the flight
    // stays ballistic and the ragdoll keeps its momentum, spin and bounces.
    airControl: {
      // Full control, not a nudge: the stick can add this much to the shot's own
      // horizontal velocity, in any of the four directions, and it keeps the
      // ragdoll's gravity, spin, momentum and collisions exactly as they were.
      accel: 16,           // m/s^2 of lean at a full stick
      maxShift: 6,         // the most the thumb can ever add, in m/s: steering, not a second sling
      radius: 0.15,        // full stick at this share of the screen's short edge
      deadzone: 0.12,      // a resting thumb is not a command
      keyStep: 60,         // px a keyboard axis pretends to have pushed
    },
    fastStepSpeed: 15,     // above this the physics runs at a finer step, so nothing is skipped
    fastStepScale: 0.5,
    dragFraction: 0.4,     // full power is this share of the screen's short edge
    dragMinPx: 110,        // ...but never a shorter or longer thumb travel than this
    dragMaxPx: 200,
    // A release is a shot whenever the finger actually moved, however little:
    // power is the pull length, so 1% is a 1% shot, not a dead pull. Only a
    // press that never moved is read as a tap and cancelled.
    yawDeadzone: 0.15,     // straight-ahead band, so a thumb wobble is not a shot off to the side
    pitchDeadzone: 0.12,   // same for the level pull: small drifts do not change the angle
    powerEase: 1,          // 1 = power follows the pull length exactly
    // The release speed follows the pull as power^curve. Below 1 the first part
    // of the drag spends its speed quickly, so the whole band is used: 10% is a
    // hop in front of the sling, 50% is halfway down the map and 100% is the far
    // end. A straight line put 10% of the drag at a third of the top speed, and
    // that is a shot that reads as far as any other.
    curve: 0.8,
    pouchPull: 1.05,       // how far the loaded body swings back at full power (m)
    yawRange: 0.8,         // +/- 46 degrees sideways
    pitchBase: 0.5,        // level pull: ~29 degrees, the angle that carries you the whole block
    pitchSpread: 0.55,     // how far pulling down/up tilts it off that base
    pitchMin: -0.3,        // dives are allowed, steep ones are not
    pitchMax: 1.0,
    poseSpinMax: Math.PI * 0.85,
    spinRatePerRad: 3.4,
    chevrons: 30,          // the aim ladder: chevrons along the predicted arc
    chevronStart: 2.2,     // metres of arc before the first one: nothing huge in the camera's face
    chevronNearCam: 10,    // chevrons nearer than this to the camera shrink, so the arc reads as a trail
    chevronGap: 0.8,       // metres between them near the sling...
    chevronGapFar: 1.9,    // ...opening out downrange, so a long shot still reads
    // Phase 3: a dotted trail over the whole predicted arc, from a tiny hop to a
    // full pull. The dots spread out on long shots so the landing stays readable.
    dots: 40,
    dotStart: 1.1,
    dotGap: 0.7,
    dotNearCam: 10,
    dotSize: 0.13,
    arcMaxTime: 9,         // long enough to draw the whole of the hardest shot
    arcGroundY: 0.88,      // pelvis height at the moment the body touches down
    // HUMAN BOWLING / CARNIVAL BOWLING: a lane needs a flatter, shorter throw
    // than the street. A straight pull lands on the head pin, a firmer pull
    // reaches the back rows, and a sideways pull walks the ball across the lane.
    // The speed factor is per level because the theme park sling stands 14 m up
    // a tower and its lane is 86 m long.
    pinAim: {
      pitchBase: 0.28,
      pitchSpread: 0.18,
      pitchMin: 0.04,
      pitchMax: 0.46,
      yawRange: 0.5,
      speedFactor: { default: 0.7, downtown: 0.7, themepark: 0.51 },
    },
  },

  // Mid-air steering: drag to lean the flight path (Pain-style air control).
  air: {
    steerAccel: 5.5,       // m/s^2 sideways
    liftAccel: 4.4,        // m/s^2 up/down
    fullDeflectPx: 90,     // drag this far for full deflection
    minY: 0.6,             // only while actually off the deck
    maxSpeed: 46,          // steering still works on the hardest launch
  },
  // Swimming reads the screen as a compass instead of a drag: the middle of the
  // screen is no stroke, the edge is full power, and anything in between eases
  // in, so a resting thumb cannot drift the body and a corner is a hard swim.
  swim: {
    deadZone: 0.18,        // share of the half-screen that counts as no input
    fullAt: 0.5,           // further out than this is full power
  },

  camera: {
    fovLandscape: 55,
    fovPortrait: 70,
    // A level may widen and lift the aim camera when its map is a whole park
    // rather than one street: the theme park is a 228 m circle, and the only
    // place its whole shape reads is from above the gate, looking down the park.
    // Fields here are copied over the rest at boot (see main.js).
    level: {
      // Section 29: the park used to open on a wide aerial of the whole map —
      // 34 m back and 26 m up, looking 55 m ahead and 16 m down. The rig read
      // as a speck. The park now opens like the street and the water park do:
      // just behind and above the sling, with the castle down the boulevard.
      // aimSide 0: the camera sits straight behind the sling on the tower, so the
      // rig stands in the middle of the frame and the shot reads up the middle
      // toward the castle. The 1.25 m street step pushed it a sixth of a screen
      // to the left here, because the park camera is further back than the street's.
      themepark: {
        aimDistance: 5.5,
        aimHeight: 1.9,
        aimLookAhead: 17,
        aimLookDrop: 1.45,
        aimSide: 0,
        aimPullBack: 0.85,
        fovLandscape: 64,
        fovPortrait: 74,
      },
      // The street's sling sits at the west end of the deck, so a camera 8.6 m
      // straight back is inside the corner block: the shot was a grey wall. It
      // now stands higher and closer, over the deck, and holds the rig and the
      // street ahead in one frame.
      downtown: { aimDistance: 9.5, aimHeight: 5.6, aimLookAhead: 11, aimLookDrop: 0.6 },
    },
    // The aim camera sits well back, so the rig frames the shot instead of
    // filling it: the plank, the arms and the flyer read against the street.
    aimDistance: 8.6,
    aimHeight: 2.7,
    aimLookAhead: 4.8,
    aimLookDrop: 0,        // a level can aim below the pad, to hold a tall map in frame
    chaseDistance: 5.4,
    chaseHeight: 2.4,
    restDistance: 8.0,     // pull back once the body stops for the aftermath view
    restHeight: 3.5,
    chaseLookAhead: 1.6,
    followLerp: 2.0,       // a heavier camera swing
    snapLerp: 6.5,
    launchLerp: 4.6,       // right after release the camera catches the body quickly
    launchLerpTime: 0.32,
    // the chase camera opens up with speed, so a 43 m/s flight stays framed
    fastSpeed: 22,         // air speed where that starts
    fastDist: 0.6,         // extra chase distance per unit of speed
    fastHeight: 0.4,
    fastAhead: 0.65,
    fastLerp: 5.5,         // extra follow rate, so the camera never falls behind
    fastFov: 5,            // the view widens a little with speed: motion, not distortion

    // free look from the sling: drag anywhere off the flyer to swing the view round
    pitchLift: 2.6,        // the camera rides up with the sling as you aim higher
    pitchAim: 1.1,         // and its look point rises with it, so the arc stays in frame
    launchKickFov: 5,      // a small field-of-view punch as the sling lets go
    launchKickTime: 0.4,
    aimPullBack: 1.5,      // the aim camera drifts back this much at full power: the sling loads
    launchCatchup: 7,      // extra camera rate right after release, fading over the blend
    slingSnapTime: 0.19,   // the fork springs back over this long instead of teleporting
    minHeight: 1.7,
    yawFollowAim: 1,       // the aim camera pans fully with the sling
    aimYawBias: 0,         // straight down the lane at load: any yaw bias skews the first frame
    aimSide: 0,            // no step to the side: the camera sits on the lane axis, so the
                           // rig, the flyer and the way ahead are centred on every map
                           // (a 1.25 m step pushed the whole view left on narrow screens)

    // Hold to look: a press that stays put turns into a free camera orbit, so the
    // map can be studied while Ouch is still there to spend. A quick drag stays a
    // swipe, which is how he lunges.
    lookHoldMs: 170,       // still for this long and the press becomes a look
    lookSlopPx: 12,        // drift past this first and it stays a swipe

    // Camera collision: a wall, roof, terrain or solid prop between the flyer
    // and the lens pulls the chase camera in front of it instead of letting it
    // clip through. The margin keeps the near plane off the surface.
    collisionMargin: 0.45,
    collisionNear: 0.14,   // closest pull-in used when a wall is right behind the flyer
  },

  // The light rig. One warm key, a cool fill and a haze that ties the far blocks in.
  lighting: {
    hemiSky: 0xdff1ff,
    hemiGround: 0x747c5c,
    hemiIntensity: 1.55,
    keyColor: 0xfff2d9,
    keyIntensity: 3.15,
    keyPos: { x: 34, y: 46, z: 22 },
    keyTarget: { x: 6, y: 0, z: 0 },
    rimColor: 0xa6c3dd,
    rimIntensity: 0.72,
    rimPos: { x: -9, y: 7, z: -12 },
    // The haze has to start past the block and reach past the far skyline: the
    // ring of distant towers stands 100-350 m out, and fog that closed at 355 m
    // erased every one of them into one flat grey wall around the city.
    fogColor: 0xd3e5f1,
    fogNear: 105,
    fogFar: 520,
    shadowMap: 2048,     // high quality; low quality drops to 1024 (see applyQuality)
    shadowMapLow: 1024,
    shadowBias: -0.0011,
    shadowNormalBias: 0.022,
  },

  // Visual-only feedback: grit behind a fast slide and wind streaks at the edge.
  fx: {
    trailSpeed: 13,        // m/s before the body kicks grit off the road
    trailHeight: 2.6,      // ...and how high it can be and still touch down
    trailInterval: 0.055,  // seconds between trail puffs
    streakSpeed: 15,       // m/s where the wind streaks start
    streakFull: 34,        // ...and where they reach full strength
  },

  turn: {
    restSpeed: 0.85,
    restAngular: 3.5,
    restTime: 0.35,
    settleTime: 2,         // legacy rest threshold; free play now waits for the inactivity clock
    ouchSettleTime: 0.5,   // legacy; an empty Ouch meter no longer ends the run by itself
    outOfOuchGrace: 6,     // countdown after 10s without a lunge, hit or score
  },

  ouch: {
    max: 4,
    start: 4,
    refundTable: [4, 2, 1, 0], // index = how many times this object was already hit
    swipeMinDistance: 22,    // a short flick is enough: any swipe anywhere counts
    swipeMaxDuration: 1600,  // a slow, deliberate phone swipe still counts
    swipeImpulse: 3.4,
    // Each lunge is weaker than the last: the first one carries you, the rest
    // are for corrections, so spending them is a choice.
    powerByLunge: [1.5, 1.08, 0.76, 0.5],
    swipeHop: 0.5,         // small lift so a lurch never glues to the deck
    swipeTumble: 0.06,
    // Every lunge lifts the body a little, and each lunge of the same launch
    // lifts less: the first hop clears a low obstacle, the last barely stirs the
    // dust. The fade is its own clock (how many successful lunges this launch
    // has taken), not the meter, so a bump from a car that hands Ouch back buys
    // another swipe but never a fresh hop. This tuning is for ordinary free-play
    // ground lunges only; water strokes, rides/ejectors, Daily Launch and Arena
    // keep the prior values below so their balance is unchanged.
    bounceStart: 3.05,     // m/s of new upward speed on the first lunge
    bounceFalloff: 0.74,   // share of the last rise the next lunge keeps
    bounceFloor: 0.16,     // m/s the fade never goes under: small, never nothing
    bounceCap: 6.5,        // m/s the bounce is never pushed past, so it cannot stack
    bounceLegacyStart: 2.6, // prior first-lunge rise kept for protected modes
    bounceLegacyFalloff: 0.75, // prior fade kept for protected modes
    waterBounce: 0.6,      // share of the bounce a kick off the water gets
    // Anything solid that runs into us hands Ouch back, even when the meter is
    // empty: a passing car, a strolling pedestrian, a rolling barrel.
    bumpCooldown: 0.9,     // seconds before the same thing can bump us again
    bumpMinSpeed: 0.35,    // a loose prop has to actually be moving to count
    // The map itself pays too: thrown into a wall, a kiosk, a tower leg or the
    // deck, the body gets Ouch back. Otherwise half the park is scenery you can
    // only bounce off, and getting around it costs meter for nothing.
    worldRefund: 1,        // Ouch for slamming into the level itself
    worldMinSpeed: 2.6,    // ...only for a real slam: speed along the contact normal
    worldCooldown: 1.6,    // seconds between scenery payouts
    // The water park has no traffic to bounce off, so the water itself hands Ouch
    // back: a belly flop off a tower hurts, a gentle slide in does not.
    waterSoftFall: 5,      // m/s downward into the pool for one Ouch
    waterHardFall: 11,     // ...and for two
    waterCooldown: 1.4,    // seconds between splashes that pay, so a paddle cannot farm it
    // A lunge taken while floating is a kick off the water: the water is a
    // surface like the deck. It only fires on a flick, because a slow drag in
    // the water is the free paddle stroke and must stay free.
    waterFlickMs: 320,     // a flick faster than this is a lunge, a slower drag a paddle
    waterKickSpeed: 5.6,   // m/s the stroke carries a swimmer at
    waterKickTime: 0.6,    // seconds the stroke lasts before the water takes over
    waterKickLift: 0.9,    // a little rise, so a kick rides the surface instead of sinking
    waterKickImpact: 0.45, // share of the deck lunge applied on the instant
    // There is deliberately no drip in the water. Floating, paddling or bobbling
    // in a pool hands nothing back however long it lasts: Ouch only comes from a
    // real impact, here or anywhere else.
    // A swipe lunges whenever the body has a surface under it. Measured from the
    // pelvis to the nearest support, so a roof, a car bonnet and the pavement all
    // count the same; height above the street no longer matters.
    groundGap: 1.85,
    // Ten seconds without a lunge, hit or score is a player who has stopped
    // playing, so the six-second countdown takes over and then the results open.
    // With Ouch in hand only time on the ground counts; with no Ouch left the
    // clock runs wherever the body is.
    idleSeconds: 10,
  },

  // Flashy callouts: the props worth a stamped word when the body smashes into them.
  flash: {
    minSpeed: 7,           // a proper whack, not a lean
    cooldown: 3,           // seconds before the same prop can call out again
    words: {
      hydrant: ['SPLOOSH!', '#7dd3ff'],
      bin: ['CLANG!', '#ffd166'],
      dumpster: ['KA-BONK!', '#ffb02e'],
      mailbox: ['KLONK!', '#ffd166'],
      bench: ['SPLINTER!', '#e0b27a'],
      lamp: ['DONG!', '#c9d6ff'],
      car: ['CRUNCH!', '#ff8a5c'],
      vehicle: ['CRUNCH!', '#ff8a5c'],
      npc: ['OOOF!', '#ff6b9a'],
      tree: ['TIMBER!', '#8ee06a'],
      bike: ['WIPEOUT!', '#7df0c6'],
      window: ['SMASH!', '#9be7ff'],
      billboard: ['SMASH!', '#9be7ff'],
      barrel: ['CLATTER!', '#ffd166'],
      crate: ['CRACK!', '#e8c48a'],
      cone: ['BOOP!', '#ffb02e'],
      cart: ['RATTLE!', '#c9d6ff'],
      foodcart: ['ORDER UP!', '#ffb02e'],
      wreckingBall: ['STEEL!', '#ff8a3d'],
      fence: ['CLANG!', '#ffd166'],
      pipes: ['CLANG!', '#c9d6ff'],
      mixer: ['KA-BONK!', '#ffb02e'],
      trash: ['SPLAT!', '#a8c47a'],
      board: ['WHACK!', '#e8c48a'],
      noodle: ['BOING!', '#ff9ac4'],
      kickboard: ['WHAP!', '#ffd75e'],
      rescueCan: ['BONK!', '#ff9a6a'],
      rescueBoard: ['WHACK!', '#e8f4ff'],
      ladder: ['CLANG!', '#d7e2ea'],
      parkSign: ['WHAM!', '#9be7c8'],
      sodaCrate: ['CLATTER!', '#ff8a5c'],
      skimmer: ['SWAT!', '#c9f0dc'],
      bucket: ['CLONK!', '#ffd166'],
      diveBoard: ['SPROING!', '#7dd3ff'],
      towel: ['SNAP!', '#ffd9a8'],
      volley: ['THWACK!', '#9be7ff'],
    },
  },

  // Cartoon flailing while the body is in the air.
  anim: {
    minY: 0.85,           // legacy height reference: the sling pose and arc readout
    groundGap: 1.9,       // pelvis-to-support distance above which the body is airborne
    strength: 15,         // target limb angular speed (rad/s) while flailing
  },

  // Life in a body that is down (src/floorLife.js). PAIN keeps the ragdoll live
  // on the ground: it twitches, tries to push up, gives up and complains. Every
  // beat is an impulse, never a written transform, so Rapier still owns the body.
  floorLife: {
    // A body counts as "left alone" while nothing is shoving it. Its own
    // twitches are faster than this and must not reset the clock.
    aloneSpeed: 1.4,        // m/s of real movement that counts as a shove
    aloneSpin: 8,           // rad/s of real spin that counts as a shove
    settleTime: 0.9,        // s left alone before the body starts to live
    spasmGap: [1.6, 3.8],   // s between twitches, a body that is only bruised
    spasmGapHurt: [0.7, 1.9], // ...and one with several bones broken
    spasmTorque: 0.085,     // N·m·s per kg of limb, per twitch
    spasmLift: 0.34,        // m/s the twitching limb lifts, so it reads as a flinch
    spasmJolt: 0.55,        // m/s the whole body jerks on every third twitch
    // The get-up attempt: plant one hand, push the chest up, hold, give up.
    pushGap: [7, 13],       // s between attempts to get up
    pushStill: 2.5,         // s the body must have been left alone before it tries
    pushPain: 0.3,          // pain level above which the body even tries
    pushPlant: 0.5,         // s the hand takes to come under the chest
    pushLiftTime: 0.85,     // s the chest and head take to come up
    pushHoldTime: 0.45,     // s it holds there, shaking
    pushDropTime: 0.55,     // s the arm takes to give way
    pushRise: 1.3,          // m/s the chest and head are driven upward
    pushPress: 0.7,         // m/s the planted hand is driven into the ground
    pushPitch: 1.5,         // rad/s the chest is pitched up
    pushGain: 6,            // how hard the servos chase those speeds
    // A roll onto the side, so a body left alone changes position now and then.
    rollGap: [9, 17],       // s between rolls
    rollTurn: 0.9,          // s the roll takes
    rollSpeed: 3.2,         // rad/s about the body's own long axis
    rollGain: 6,            // how hard the roll is driven
    rollPush: 0.5,          // m/s sideways, so the body shifts off its spot
    rollLift: 0.55,         // m/s upward at the start, so it can turn over
    // The head follows the wreckage: a target every few seconds, a turn every frame.
    lookGap: [2.6, 5.5],    // s between new targets
    lookServo: 4.5,         // rad/s of turn per radian of error
    lookTorque: 0.03,       // torque impulse per kg per rad/s
    lookDamp: 0.35,         // how much the head's own spin is braked
    wakeGap: 0.5,           // s between checks that the body is still awake
    groanGap: [5.5, 9],     // s between groans, a body that is only bruised
    groanGapHurt: [1.9, 3.4], // ...and one that is badly hurt
    groanPain: 0.08,        // pain level under which the body stays quiet
    startleRadius: 14,      // m: a wreck this close makes the body flinch
    startleGap: 2.2,        // s between flinches
    // The same life for the people and the animals the player knocks over.
    // Every body keeps its own clock, and only the few near the camera pay for
    // it, so a street full of victims never moves on one beat and never costs
    // the frame the player is watching.
    crowd: {
      range: 26,            // m from the camera: past this a downed body lies still
      downY: 0.7,           // m of pelvis height under which the body is on the deck
      painBase: 0.45,       // pain of a body that has just been knocked over
      painPerHit: 0.13,     // ...plus this for each further hit it has taken
      painMax: 0.85,        // a bystander never out-hurts a badly broken player
      critterPain: 0.55,    // an animal that has been hit is frightened as well as hurt
      critterHit: 0.16,     // ...and every further hit adds this
    },
  },

  // Airborne pose. The limbs are servoed toward a pose that reads the flight
  // (sprawl to dive) and the player's thumb (reach, brake, scissor), instead of
  // windmilling on a sine wave. See src/airPose.js for the shapes.
  airPose: {
    steerEase: 0.13,      // s for the thumb's shape to arrive
    styleEase: 0.4,       // s for the dive/tuck blend to follow the speed
    diveFrom: 12,         // m/s where the dive starts to take over
    diveTo: 30,           // ...and where the arms are fully swept back
    tuckFrom: 3,          // m/s below which the body sprawls with knees up
    tuckTo: 12,
    flowSpeed: 1.2,       // below this the flight axis is taken from the camera
    flutterRate: 6.4,     // rad/s of the wind tremble riding on every bone
    armFlutter: 0.10,     // how far an arm wanders off its pose, radians
    legFlutter: 0.11,
    flutterSpeed: 26,     // the speed that makes the tremble loudest
    servo: 11,            // rad/s of correction per radian of pose error
    servoRamp: 0.28,      // s the pose fades in after the sling lets go
    torque: 0.03,         // torque impulse per kg per rad/s of error
    headServo: 5,         // the head is lighter: it settles last, on purpose
    spineServo: 9,        // the torso leads the body into the flight path
    pelvisServo: 3.2,     // and the hips lean the whole body into it
    crumpleHold: 0.5,     // s an impact owns the limbs before the pose resumes
    rideWithBody: 0.7,    // how much of the pose turns with the body's own up axis
  },

  // The first real whack of a launch: a beat of frozen physics and a shove on the camera.
  // Phase 6: reusable interactive objects. Every prop type belongs to one of three
  // categories, and each category carries its own mass, grip, bounce, damping and
  // how much of a hit it actually takes. Only the types in `selection` are wired to
  // the system so far; the rest of the street keeps its old behaviour until the
  // category has been tested in play.
  interactive: {
    toppleKick: 0.3,     // how much of a hard hit becomes a tipping torque
    selection: ['cone', 'chair', 'crate', 'bin', 'bench', 'barrier', 'dumpster', 'planter',
      'cart', 'foodcart', 'fence', 'pipes', 'mixer', 'trash', 'board', 'cooler', 'buoy',
      // the pool-deck kit: foam toys, rescue gear, ladders, signs and stock
      'noodle', 'kickboard', 'rescueCan', 'rescueBoard', 'ladder', 'parkSign',
      'sodaCrate', 'skimmer', 'bucket', 'diveBoard',
      // the beach's loose kit: towels and a volleyball
      'towel', 'volley',
      // the theme park's own kit: clay pots, tins and bottles, prize balls and
      // plush, the tables and pallets of the midway
      'pot', 'can', 'ball', 'floatToy', 'tube', 'table', 'pallet'],
    categories: {
      // light: skitters away, bounces a little, settles fast
      light: {
        friction: 0.5, restitution: 0.2, linearDamping: 0.1, angularDamping: 0.3,
        pushSpeed: 6, maxPush: 7, topple: 1.2, maxSpin: 10,
        sleepSpeed: 0.08, sleepSpin: 0.25, settleTime: 0.35,
      },
      // medium: takes a real shove, slides, tips over, holds its place once still
      medium: {
        friction: 0.72, restitution: 0.08, linearDamping: 0.08, angularDamping: 0.4,
        pushSpeed: 2.4, maxPush: 2.4, topple: 0.9, maxSpin: 8,
        sleepSpeed: 0.06, sleepSpin: 0.2, settleTime: 0.5,
      },
      // heavy: barely budges, and only tips with a properly hard hit
      heavy: {
        friction: 0.9, restitution: 0.02, linearDamping: 0.15, angularDamping: 0.6,
        pushSpeed: 0.55, maxPush: 0.6, topple: 0.35, maxSpin: 3,
        sleepSpeed: 0.05, sleepSpin: 0.18, settleTime: 0.7,
      },
    },
    // Real-world-ish masses in kg: a cone is ankle high, a skip is not going anywhere.
    mass: {
      cone: 4, chair: 8, table: 10, pallet: 14, parasol: 7, mailbox: 15, newsbox: 16, meter: 9,
      crate: 26, barrel: 30, bin: 14, bench: 52, barrier: 24, boom: 45, sign: 18,
      dumpster: 120, planter: 85, canopy: 90, lamp: 65, hydrant: 55,
      cart: 12, foodcart: 70, fence: 22, pipes: 38, mixer: 210, trash: 7, board: 9,
      cooler: 14, buoy: 5,
      // foam is almost weightless, a ladder is steel, a board is a real springboard
      noodle: 2, kickboard: 3, rescueCan: 6, rescueBoard: 9, sodaCrate: 7, bucket: 3,
      skimmer: 7, parkSign: 20, ladder: 24, diveBoard: 70,
      towel: 1.2, volley: 0.28,
      // the park's kit: a pot is clay, a tin is nearly nothing, a plush is soft
      pot: 6, can: 1.2, ball: 0.8, floatToy: 2.5, tube: 2,
    },
    // these shapes roll once they are on their side instead of scraping along
    rolls: ['barrel', 'bin'],
    rollFriction: 0.6,
    rollDamping: 0.35,
    rollStop: 0.7,       // m/s below which a roller is braked to a stop
  },

  impact: {
    speed: 6,            // closing speed that counts as a hard hit (m/s)
    freeze: 0.07,        // seconds the world holds still
    freezeCooldown: 0.55,// an extreme hit can freeze the world again, but not often
    punch: 0.45,         // metres the camera is shoved away from the hit
    punchTime: 0.26,     // seconds for the shove to settle
    punchSpeed: 14,      // speed at which the shove is at full strength
    punchCooldown: 0.22, // no machine-gun camera kicks from a slide along a wall
    referenceSpeed: 9,   // closing speed that counts as a full-strength impact
    // A body can shove a light prop along the hit; a car shrugs it off.
    shove: 0.34,         // extra impulse per tier rank, per kg of prop
    shoveMaxMass: 60,
    shoveMaxSpeed: 11,
    // body reaction: how much a hit curls the limbs, and how much it tumbles
    reactCurl: 0.42,
    reactTumble: 0.3,
    reactMax: 2,
    reactMinSpeed: 4,    // below this the body is barely moving: no extra kick
    reactCooldown: 0.22, // one reaction per beat, so a pile cannot kick it forever
    // soft dust puffs per tier: light, medium, heavy, extreme
    dust: [0, 4, 7, 12],
    // the body meeting the ground, a roof or a wall is an impact of its own: it
    // hurts the part that landed, can break a bone, and counts in the results
    landingSpeed: 6.5,     // closing speed before a landing is worth counting
    landingCooldown: 0.35, // one landing impact per body part per this many seconds
    landingScore: 120,     // points per unit of landing strength, before the combo
    // Only the first few landings of a run pay: a body bouncing on the same deck
    // over and over must not turn into a score machine.
    landingPaid: 3,        // landings that pay at all
    landingFalloff: 0.45,  // each later landing pays this share of the one before it
    // the shared impact log: what counts as a hit at all, and how close two
    // touches have to be to be the same contact
    log: { minSpeed: 1.4, merge: 0.12 },
  },

  // Phase 7: breakables. A prop takes damage from how hard it is hit, not from a
  // single touch. Weak taps do nothing, hard hits crack it, and enough damage (or
  // one extreme hit) turns it into physics debris that can hit other props.
  breakable: {
    maxBreaksPerLaunch: 8,   // performance guard: only so much wreckage per throw
    chainMinSpeed: 5.5,      // m/s of prop-into-prop before it starts damaging
    chainCooldown: 0.35,     // seconds between chain damage on the same prop
    debrisMinSpeed: 5.0,     // a flung splinter needs this much to chip something
    debrisChipGain: 0.9,     // how fast a faster chunk damages harder
    kinds: {
      wood:  { hp: 1.55, minStrength: 0.62, pieces: 7 },
      panel: { hp: 1.15, minStrength: 0.62, pieces: 4 },
      // a sign is a painted board on two posts: it takes a real hit, then it comes
      // apart into board shards, post lengths and its cap rail
      sign:  { hp: 1.0, minStrength: 0.5, pieces: 8 },
      // glass is thin: one real hit and the whole pane goes, into as many shards
      // as the pane is big enough for (see pieceSpec, which tiles it)
      glass: { hp: 0.5, minStrength: 0.3, pieces: 40 },
    },
    // the small first batch: wooden crates and road barriers
    types: {
      crate: 'wood', barrier: 'panel', window: 'glass', vanGlass: 'glass',
      parkSign: 'sign', zoneSign: 'sign',
      // the theme park's sky pass: party balloons and the ring road's bulb
      // strings pop like glass, through the same shard path as a shop window
      balloon: 'glass', lightString: 'glass',
    },
  },

  // Phase 8: parked vehicles. A few cars wait along the block as heavy dynamic
  // props on a suspension: a hit rocks them and shifts them a hand's width, never
  // throws them. Damage is cosmetic (dents, a popped door), plus a car alarm.
  vehicles: {
    defaultKind: 'sedan',
    // real-world-ish kerb weights, so a car is tens of crates heavy
    kinds: {
      compact: { mass: 820 },
      hatch:   { mass: 950 },
      sedan:   { mass: 1150 },
      pickup:  { mass: 1550 },
      van:     { mass: 1900 },
    },
    minStrength: 0.35,      // a lean against the body does nothing
    shiftGain: 0.5,         // m/s of lurch per point of impact strength
    maxShiftSpeed: 2.4,     // hardest a parked car is ever shoved
    maxSpeed: 3,            // ...and it never becomes a projectile
    rockGain: 0.7,          // rad/s of body lean per point of strength
    rockMax: 1.8,
    maxLean: 0.09,          // ~5 degrees: it rocks on its springs, it does not roll
    spring: 55,             // righting stiffness of the visual suspension
    damping: 6.5,           // ...and how quickly the rocking dies away
    grip: 0.55,             // tyres let it lurch, not slide like a crate
    restitution: 0.02,
    linearDamping: 0.9,
    angularDamping: 2.4,
    alarm: { minStrength: 1.0, cooldown: 4.5 },
    damage: { dent: 0.9, panel: 2.6, wreck: 4.4, max: 6, gain: 0.7, speedBonus: 24 },
  },

  // Explosive crates: a big shove on the body, a much gentler nudge on nearby props.
  //
  // Section 21: every blast radius here is 10% wider than it was, and nothing
  // else moved. The radius is the reach of the bang: the distance at which the
  // shove falls to nothing. Power, damage, bonus, timers and the fireball are
  // the same numbers as before, so the centre of a blast hits exactly as hard
  // as it did and only the edge of it reaches further.
  //   4.5 -> 4.95    6 -> 6.6    5.6 -> 6.16
  //   6.2 -> 6.82    5.2 -> 5.72
  explosion: {
    radius: 4.95,         // how far the blast reaches the ragdoll (was 4.5)
    ragdollPower: 21,     // m/s of delta-v at the centre
    propRadius: 6.6,      // props feel the blast out to here: the aftershock (was 6)
    propPower: 9.5,       // big: nearby props get thrown, not nudged
    propMaxSpeed: 4.5,    // still a ceiling, so nothing leaves the pier
    upBias: 0.62,
    bonus: 12000,
    // The fountain is the one big payday on the map: one crate in the water and
    // the whole thing goes up, once per launch.
    fountainBonus: 60000,
    shake: 1.15,
    flashLife: 1,
    shopRadius: 6.16,     // a blast this close tears a shopfront open (was 5.6)
    // Food carts and the pool bombs chain: one bang sets off its neighbours a
    // beat later, so a single touch can turn a row of carts into a fireworks show.
    chainRadius: 6.82,
    // dry props chain a little tighter than a row of food carts, but they do
    // chain: a barrel going off in a ring takes the ring with it
    dryChainRadius: 5.72,
    dryChainDepth: 8,
    chainDelay: 0.09,
    // The deep pool makes a much wetter, taller bang than a crate on the street.
    pool: {
      radius: 9.24,       // was 8.4
      ragdollPower: 28,
      propRadius: 8.36,   // was 7.6
      propPower: 13.5,
      propMaxSpeed: 7.5,
      upBias: 1.3,
    },
    // The fountain erupts across the whole plaza: the water column and the stone
    // hit everything in a wide ring around it.
    fountain: {
      radius: 13.75,      // was 12.5
      ragdollPower: 34,
      propRadius: 12.1,   // was 11
      propPower: 16,
      propMaxSpeed: 9,
      upBias: 1.9,
    },
    fountainWater: {
      fire: 0x49c8f1, core: 0xffffff, ring: 0xd8f8ff, light: 0xa9ecff,
      label: 'FOUNTAIN ERUPTION!', bits: [0x5fc4e6, 0xeafcff, 0x2e7fa6, 0xbfeaf7],
    },
    // Each cart carries its own food palette: fire, core, shock ring, light and
    // the colour of the chunks thrown out of it.
    food: {
      taco: {
        fire: 0xff6a1e, core: 0xffe08a, ring: 0xffb03a, light: 0xffa04a,
        label: 'SALSA BOOM!', bits: [0xf2b632, 0x5fa64b, 0xd14b2e, 0xffe0a3],
      },
      gelato: {
        fire: 0xff6fb5, core: 0xfff2f8, ring: 0x7de0d2, light: 0xff9ad3,
        label: 'GELATO SPLAT!', bits: [0xff9ecb, 0xfff0d2, 0x7de0d2, 0xc98bff],
      },
      lemonade: {
        fire: 0xffd23f, core: 0xffffd9, ring: 0x9be36a, light: 0xffe66a,
        label: 'LEMON SQUEEZE!', bits: [0xffe24a, 0xfff6b0, 0x9be36a, 0xffffff],
      },
    },
  },

  // the brick stacks on the shop roofs: drop into the open mouth and a backdraft
  // fires the body straight up into the sky
  chimney: {
    blast: 26,      // metres per second straight up
    side: 3.4,      // sideways scatter, so it never goes perfectly vertical
    reach: 0.62,    // how far from the flue centre still counts as inside
    depth: 1.7,     // how far below the rim the body still counts as in the flue
  },

  score: {
    // The whole scale is deliberately cartoon-loud, but every point is earned:
    // a launch starts at zero, ordinary hits are in the hundreds, and a clean
    // long-distance chain run climbs into six figures.
    legendaryTarget: 1000000,
    bestTargets: { weak: 10000, medium: 30000, full: 120000, legendary: 1000000 },
    tiers: [
      { at: 100000, label: 'SIX FIGURE SLAM' },
      { at: 250000, label: 'MAYHEM MACHINE' },
      { at: 500000, label: 'CITY WRECKER' },
      { at: 1000000, label: 'LEGENDARY RUN' },
    ],
    basePoints: 150,
    npcBonus: 2500,       // hitting a person on the pier pays extra
    // every prop pays at least this, whatever its own bonus says: a cone and a
    // crate are both things to hit, and a hit on either is worth showing
    minPropBonus: 500,
    propBonusScale: 1,    // per-level trim for the prop's own authored bonus
    beatScale: 1,         // per-level trim for water / slide / ride beats
    explosionBonus: 12000,
    fountainBonus: 60000,
    landingScore: 130,
    landingPaid: 3,
    landingFalloff: 0.45,
    bikerBonus: 2500,     // knocking a cyclist clean off the bike
    truckBed: 4000,       // landing in the back of a moving pickup
    teacup: 6000,         // landing inside a spinning teacup at the fair
    ferris: 8000,         // riding a gondola on the big wheel
    train: 7000,          // getting into a moving carriage of the park express
    coaster: 9000,        // landing in a car of a big coaster at its station
    trainEscape: 12000,   // blowing the powder keg and leaving the train by air
    haunt: 5000,          // the haunted manor spitting a flyer out of its chimney
    castleChute: 4000,    // the castle's open gate spitting a flyer out of its back door
    dragPoints: 800,      // per beat while a vehicle keeps shoving the body
    dragStep: 0.75,
    chimneyBlast: 12000,  // falling into a shop chimney and getting fired into the sky
    heliBonus: 20000,     // the circling helicopter is a skill shot
    shopBonus: 20000,     // blowing a whole shop apart
    referenceSpeed: 6,
    minSpeedFactor: 0.25,
    maxSpeedFactor: 3,
    minImpactSpeed: 1.4,
    hitCooldown: 0.3,
    // Phase 11: consecutive qualifying collisions inside this window build a
    // multiplier. A light lean never starts a combo; a real hit does.
    // Phase 3: passive states never farm score. A body at rest/perched on a
    // surface, or floating/submerged without a paddle or kick, pays nothing.
    antiFarm: {
      idleSpeed: 0.85,       // m/s: slower than this while supported counts as idle
      submergedDepth: 0.25,  // m under the waterline before it reads as submerged
    },
    combo: {
      window: 3.0,          // seconds of no qualifying hit before it decays
      minStrength: 0.5,     // medium hit or better (see impact.js tiers)
      step: 0.5,            // each extra hit adds half a multiplier
      maxMultiplier: 25,    // long chains turn into a proper score avalanche
      milestones: [
        { count: 5, bonus: 3000 },
        { count: 10, bonus: 12000 },
        { count: 15, bonus: 30000 },
        { count: 20, bonus: 65000 },
        { count: 30, bonus: 150000 },
        { count: 40, bonus: 250000 },
        { count: 50, bonus: 500000 },
      ],
    },
    // Phase 11: what each scoring category is worth. Impact points are basePoints
    // scaled by speed plus one of these tier bonuses, then multiplied by the combo.
    awards: {
      // Distance pays, but it is the small print of a launch: a thousand metres
      // of empty air is worth less than one good chain of impacts.
      distancePerMetre: 100, // paid on the furthest point reached, after the free zone
      distanceFree: 12,
      tier: { light: 0, medium: 180, heavy: 800, extreme: 1800 },
      newObject: 300,       // first time a launch touches a given prop
      newType: 600,         // first time it touches a kind of prop
      topple: 400,
      destroy: 5000,
      vehicle: 800,
      vehicleCooldown: 1.2, // per vehicle: a long scrape cannot farm the bonus
      chain: 1500,
      nearMiss: 200,
      // Glass comes down in pieces, and a throw that takes out pane after pane
      // pays more for each one: the window glass in this city is worth wrecking.
      // Indexed by how many panes the throw has taken so far.
      glassCascade: [0, 0, 3500, 8000, 14000, 22000, 32000, 45000],
      bird: 3000,           // threading the flock: a pure skill shot, so it pays
      // a fairy is small, quick and lower than the flock, so it is worth the
      // chase but not as much as a clean pass through the birds
      fairy: 1200,
      // the dragon is the biggest thing in the sky and the hardest to hit: one
      // clean pass is worth more than a whole flock of birds
      dragon: 6000,
      // Every tree a throw takes down pays more than the last one, so a run
      // through the park's wood turns into a chain of its own. Indexed by how
      // many trees this throw has felled so far.
      timberCascade: [0, 900, 2200, 4200, 6800, 10000, 14000, 19000],
    },
    // A close pass that never connects still counts as a skill beat.
    nearMiss: {
      radius: 1.45,         // horizontal metres from the pelvis to the prop
      rise: 1.9,            // ...and how far above the prop it can pass
      minSpeed: 5.5,
      interval: 0.05,       // seconds between scans
      grace: 1.5,           // a prop hit this recently is not a near miss
    },
    // Named combos live with their level: see src/combos.js.
    //
    // PHASE F: every level plays on its own sheet. The block above stays the
    // street's sheet and the fallback for an unknown mode; the three playable
    // levels each spell out their own impact, distance, combo, tier and target
    // numbers so a long throw in a big park does not pay ten times a long throw
    // down the street.
    levels: {
      downtown: {
        legendaryTarget: 1000000,
        bestTargets: { weak: 10000, medium: 30000, full: 120000, legendary: 1000000 },
        tiers: [
          { at: 100000, label: 'SIX FIGURE SLAM' },
          { at: 250000, label: 'MAYHEM MACHINE' },
          { at: 500000, label: 'CITY WRECKER' },
          { at: 1000000, label: 'LEGENDARY RUN' },
        ],
        basePoints: 150,
        referenceSpeed: 6,
        minSpeedFactor: 0.25,
        maxSpeedFactor: 3,
        minImpactSpeed: 1.4,
        hitCooldown: 0.3,
        npcBonus: 2500,
        minPropBonus: 500,
        propBonusScale: 1,
        beatScale: 1,
        explosionBonus: 12000,
        fountainBonus: 60000,
        landingScore: 130,
        landingPaid: 3,
        landingFalloff: 0.45,
        bikerBonus: 2500,
        truckBed: 4000,
        dragPoints: 800,
        dragStep: 0.75,
        chimneyBlast: 12000,
        heliBonus: 20000,
        shopBonus: 20000,
        combo: {
          window: 3.0,
          minStrength: 0.5,
          step: 0.5,
          maxMultiplier: 25,
          milestones: [
            { count: 7, bonus: 3000 },
            { count: 12, bonus: 12000 },
            { count: 18, bonus: 30000 },
            { count: 24, bonus: 65000 },
            { count: 32, bonus: 150000 },
            { count: 42, bonus: 250000 },
            { count: 52, bonus: 500000 },
          ],
        },
        awards: {
          distancePerMetre: 100,
          distanceFree: 12,
          tier: { light: 0, medium: 180, heavy: 800, extreme: 1800 },
          newObject: 300,
          newType: 600,
          topple: 400,
          destroy: 5000,
          vehicle: 800,
          vehicleCooldown: 1.2,
          chain: 1500,
          nearMiss: 200,
          glassCascade: [0, 0, 3500, 8000, 14000, 22000, 32000, 45000],
          bird: 3000,
          fairy: 1200,
          dragon: 6000,
          timberCascade: [0, 900, 2200, 4200, 6800, 10000, 14000, 19000],
        },
      },
      waterpark: {
        legendaryTarget: 900000,
        bestTargets: { weak: 6000, medium: 25000, full: 110000, legendary: 900000 },
        tiers: [
          { at: 90000, label: 'PARK WIPEOUT' },
          { at: 220000, label: 'SPLASH MACHINE' },
          { at: 450000, label: 'WAVE WRECKER' },
          { at: 900000, label: 'LEGENDARY PARK RUN' },
        ],
        basePoints: 135,
        referenceSpeed: 7,
        minSpeedFactor: 0.25,
        maxSpeedFactor: 2.9,
        minImpactSpeed: 1.4,
        hitCooldown: 0.3,
        npcBonus: 1900,
        minPropBonus: 500,
        propBonusScale: 0.75,
        beatScale: 0.6,
        explosionBonus: 8000,
        fountainBonus: 30000,
        landingScore: 100,
        landingPaid: 3,
        landingFalloff: 0.45,
        bikerBonus: 1800,
        truckBed: 2800,
        dragPoints: 500,
        dragStep: 0.75,
        chimneyBlast: 8000,
        heliBonus: 12000,
        shopBonus: 12000,
        combo: {
          window: 2.6,
          minStrength: 0.5,
          step: 0.45,
          maxMultiplier: 20,
          milestones: [
            { count: 5, bonus: 3000 },
            { count: 10, bonus: 12000 },
            { count: 17, bonus: 26000 },
            { count: 24, bonus: 52000 },
            { count: 32, bonus: 100000 },
            { count: 42, bonus: 180000 },
            { count: 52, bonus: 340000 },
          ],
        },
        awards: {
          distancePerMetre: 18,
          distanceFree: 25,
          tier: { light: 0, medium: 165, heavy: 720, extreme: 1600 },
          newObject: 270,
          newType: 540,
          topple: 360,
          destroy: 4400,
          vehicle: 700,
          vehicleCooldown: 1.2,
          chain: 1300,
          nearMiss: 150,
          glassCascade: [0, 0, 2500, 5500, 9500, 15000, 22000, 30000],
          bird: 2200,
          fairy: 900,
          dragon: 4500,
          timberCascade: [0, 700, 1700, 3200, 5100, 7500, 10500, 14000],
        },
      },
      themepark: {
        legendaryTarget: 950000,
        bestTargets: { weak: 5000, medium: 25000, full: 120000, legendary: 950000 },
        tiers: [
          { at: 95000, label: 'MIDWAY MAYHEM' },
          { at: 240000, label: 'RIDE WRECKER' },
          { at: 480000, label: 'PARK PANIC' },
          { at: 950000, label: 'LEGENDARY RUN' },
        ],
        basePoints: 140,
        referenceSpeed: 7.5,
        minSpeedFactor: 0.25,
        maxSpeedFactor: 2.95,
        minImpactSpeed: 1.4,
        hitCooldown: 0.3,
        npcBonus: 2050,
        minPropBonus: 500,
        propBonusScale: 0.8,
        beatScale: 0.68,
        explosionBonus: 9000,
        fountainBonus: 40000,
        landingScore: 95,
        landingPaid: 3,
        landingFalloff: 0.45,
        bikerBonus: 1800,
        truckBed: 2500,
        dragPoints: 500,
        dragStep: 0.75,
        chimneyBlast: 8000,
        heliBonus: 12000,
        shopBonus: 12000,
        teacup: 4000,
        ferris: 5500,
        train: 4500,
        coaster: 6000,
        trainEscape: 9000,
        haunt: 3500,
        castleChute: 3000,
        combo: {
          window: 2.8,
          minStrength: 0.5,
          step: 0.48,
          maxMultiplier: 22,
          milestones: [
            { count: 5, bonus: 2800 },
            { count: 14, bonus: 11000 },
            { count: 20, bonus: 24000 },
            { count: 28, bonus: 50000 },
            { count: 36, bonus: 105000 },
            { count: 46, bonus: 180000 },
            { count: 56, bonus: 340000 },
          ],
        },
        awards: {
          distancePerMetre: 27,
          distanceFree: 18,
          tier: { light: 0, medium: 170, heavy: 740, extreme: 1650 },
          newObject: 280,
          newType: 560,
          topple: 380,
          destroy: 4600,
          vehicle: 750,
          vehicleCooldown: 1.2,
          chain: 1350,
          nearMiss: 160,
          glassCascade: [0, 0, 2800, 6200, 11000, 17000, 25000, 34000],
          bird: 2400,
          fairy: 1400,
          dragon: 4500,
          timberCascade: [0, 800, 1900, 3500, 5600, 8200, 11500, 15500],
        },
      },
    },
  },

  // What a device is asked to carry. main.js picks the profile from the screen
  // and pointer it finds itself on; the park reads these while it builds and
  // every frame while it runs. Distances are metres.
  performance: {
    crowdDensity: 1,        // share of the background crowd that spawns on a desktop
    crowdDensityLow: 0.5,   // ...and on a phone (queues and lifeguards always stay)
    waterDetail: 1,         // water sheet spacing factor: 1 = a vertex every 2.2 m
    waterDetailLow: 0.55,   // ...and on a phone, roughly a vertex every 4 m
    npcCull: 110,           // past this the visitor is not drawn or posed at all
    npcFar: 34,             // past this they are one baked pose instead of 11 bodies
    npcFarLow: 26,          // ...and on a phone, where draw calls are the bottleneck
    npcHalf: 58,            // past this they pose every other frame
    npcShadow: 55,          // past this they stop casting a shadow
    waterCull: 130,         // pools further away keep their last shape (no ripples)
    propCull: 150,          // small prop visuals past this are not drawn (physics stays live)
    propCullLow: 78,        // ...and on a phone, where draw calls are the bottleneck
    floatSleep: 62,         // river/wave floats further out than this ride still and asleep
    floatAwake: 14,         // calm-pool floats within this radius keep bobbing
    floatRiverSleep: 38,    // river floats further out than this stop drifting (desktop)
    floatRiverSleepLow: 26, // ...and on a phone
    floatRiverWake: 30,     // they wake again when the camera comes this close
    floatRiverWakeLow: 20,
    settleEvery: 0.033,     // how often the loose props are checked for sleep (30 Hz)
  },
};
