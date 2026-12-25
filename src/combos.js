// Named combos belong to a level. Touch two or three different things inside the
// combo window, in any order, and the level pays a flat bonus once. The street's
// recipes are unchanged; every level after it brings its own, so a new place pays
// for the moves it is actually built around instead of inheriting somebody
// else's.
//
// `types` are the kinds the level can really produce: prop types as they are
// named in the level, plus the moves this game scores itself - 'water' for a body
// going in, 'slide' for a flume, 'vent' for an air lift, 'bowl' for the bowl.
import { LEVELS } from './menu.js';

export const LEVEL_COMBOS = {
  downtown: [
    { id: 'binjuice',     name: 'BIN JUICE',     types: ['crate', 'dumpster'],           bonus: 5000 },
    { id: 'signspinner',  name: 'SIGN SPINNER',  types: ['canopy', 'sign'],              bonus: 7500 },
    { id: 'pierpressure', name: 'PIER PRESSURE', types: ['barrel', 'dumpster', 'crate'], bonus: 12000 },
    // the city's windows are real glass now: take one out and go through the
    // shopfront after it, and the street pays for the mess
    { id: 'glasshouse',   name: 'GLASS HOUSE',   types: ['window', 'crate'],             bonus: 9000 },
    { id: 'shardstorm',   name: 'SHARD STORM',   types: ['window', 'dumpster'],          bonus: 11000 },
  ],
  waterpark: [
    { id: 'splashdown', name: 'SPLASH DOWN', types: ['slide', 'water'],   bonus: 6000 },
    { id: 'poolparty',  name: 'POOL PARTY',  types: ['water', 'npc'],     bonus: 8000 },
    { id: 'floatilla',  name: 'FLOATILLA',   types: ['ball', 'tube'],     bonus: 7000 },
    { id: 'loungepool', name: 'LOUNGE POOL', types: ['lounger', 'water'], bonus: 7500 },
    { id: 'theflush',   name: 'THE FLUSH',   types: ['bowl', 'water'],    bonus: 12000 },
    { id: 'fullsend',   name: 'FULL SEND',   types: ['vent', 'water'],    bonus: 15000 },
    // the wave beach's own moves: the decks are lined with things to hit on the
    // way into the swell
    { id: 'coolerrun',  name: 'COOLER RUN',  types: ['cooler', 'water'],  bonus: 8000 },
    { id: 'buoybash',   name: 'BUOY BASH',   types: ['buoy', 'ball'],     bonus: 6500 },
    { id: 'terracetumble', name: 'TERRACE TUMBLE', types: ['lounger', 'parasol'], bonus: 7500 },
  ],
  // the theme park pays for the moves its own furniture makes: a bench and a
  // bin, the food court, a ride queue, the prize shelf, and a midway pass
  themepark: [
    { id: 'benchpress', name: 'BENCH PRESS', types: ['bench', 'bin'],               bonus: 6000 },
    { id: 'cafeteria',  name: 'CAFETERIA',   types: ['table', 'chair'],             bonus: 7000 },
    { id: 'queueline',  name: 'QUEUE LINE',  types: ['cone', 'barrier'],            bonus: 8000 },
    { id: 'prizefight', name: 'PRIZE FIGHT', types: ['floatToy', 'ball'],           bonus: 9000 },
    { id: 'carnival',   name: 'CARNIVAL',    types: ['parasol', 'board', 'pallet'], bonus: 12000 },
    // the fairies make their own recipes: swat one out of the air after the park
    // has already been hit, and the move is worth a flat bonus
    { id: 'fairydust',  name: 'FAIRY DUST',  types: ['fairy', 'floatToy'],          bonus: 9000 },
    { id: 'pixiepanic', name: 'PIXIE PANIC', types: ['fairy', 'npc'],               bonus: 8000 },
    // the catapult yard behind the castle: the back-door landing is packed with
    // plush, prize tins and crates, so one roll through it touches all three
    { id: 'castlecascade', name: 'CASTLE CASCADE', types: ['crate', 'floatToy', 'can'], bonus: 14000 },
    // the sky pass: pop a balloon and take the road's lights out in the same
    // throw, or bounce off a trampoline and on into a bunch of balloons
    { id: 'lightshow', name: 'LIGHT SHOW', types: ['lightString', 'balloon'], bonus: 10000 },
    { id: 'skybounce', name: 'SKY BOUNCE', types: ['trampoline', 'balloon'], bonus: 12000 },
  ],
};

export function combosFor(levelId) {
  return LEVEL_COMBOS[levelId] || [];
}

/** Level ids on the picker that would ship with no combos of their own. */
export function levelsMissingCombos(levels = LEVELS) {
  // a card that is not open yet has no combos to check: it is not a level
  return levels
    .filter((level) => level.comingSoon !== true)
    .filter((level) => !(LEVEL_COMBOS[level.id] || []).length)
    .map((level) => level.id);
}
