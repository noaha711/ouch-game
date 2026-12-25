// The mode registry: the one place that knows a mini-game exists.
//
// Adding a game is meant to be a new file plus one import, never an edit to the
// runtime. main.js asks the run for its `world` hooks and for its HUD text; it
// never asks "which mode is this?". challenges.js stays pure data. So a game is:
//
//   src/modes/your-game.js   the rules, the HUD copy and the world hooks
//   src/modes/index.js       one import line, so the module loads
//   src/challenges.js        one def with mode: 'your-mode' and its layout
//
// The contract is checked on registration: a descriptor missing a piece fails
// loudly at boot instead of quietly scoring zero in a player's run.

const DATABASE = new Map();

const REQUIRED = ['id', 'label', 'state', 'event', 'throwEnd', 'progress', 'extra', 'lines'];
const REQUIRED_TYPES = {
  state: 'function',
  event: 'function',
  throwEnd: 'function',
  progress: 'function',
  extra: 'function',
  lines: 'function',
};

/** The default launch words for a mode that does not name its own. */
const DEFAULT_CATALOG = { one: 'THROW', many: 'THROWS' };

export function registerMode(mode) {
  if (!mode || typeof mode !== 'object') throw new Error('registerMode needs a descriptor object');
  const missing = REQUIRED.filter((key) => !(key in mode));
  if (missing.length) throw new Error(`mode "${mode.id || '?'}" is missing: ${missing.join(', ')}`);
  for (const [key, type] of Object.entries(REQUIRED_TYPES)) {
    if (typeof mode[key] !== type) throw new Error(`mode "${mode.id}": ${key} must be a ${type}`);
  }
  if (typeof mode.id !== 'string' || !/^[a-z][a-z0-9-]*$/.test(mode.id)) {
    throw new Error(`mode id "${mode.id}" must be lower-case words joined by dashes`);
  }
  if (DATABASE.has(mode.id) && DATABASE.get(mode.id) !== mode) {
    throw new Error(`mode "${mode.id}" is already registered`);
  }
  const entry = {
    catalog: DEFAULT_CATALOG,
    world: null,
    ...mode,
  };
  DATABASE.set(entry.id, entry);
  return entry;
}

export function getMode(id) {
  return (id && DATABASE.get(id)) || null;
}

export function hasMode(id) {
  return !!getMode(id);
}

/** Every registered mode, in registration order. */
export function listModes() {
  return [...DATABASE.values()];
}

export function modeIds() {
  return [...DATABASE.keys()];
}

/** The noun the HUD and the cards use for a launch: BALLS in the lanes. */
export function launchWord(id, plural = true) {
  const mode = getMode(id);
  if (!mode) return plural ? 'THROWS' : 'THROW';
  return plural ? mode.catalog.many : mode.catalog.one;
}

/** The short label a card puts in front of the location: BOWLING, BUOYS... */
export function modeLabel(id) {
  return getMode(id)?.label || 'CHALLENGE';
}

/** A one-line summary of a game's arena, for the hub card. */
export function modeDetail(def) {
  const mode = getMode(def && def.mode);
  if (!mode) return '';
  if (typeof mode.catalog.detail === 'function') return mode.catalog.detail(def);
  return mode.catalog.detail || '';
}
