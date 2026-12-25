// SECTION 14 / PHASE 18 — the opening instructions.
//
// One owner resolves the mode the player just entered, picks the right copy,
// and shows at most one instruction layer for each fresh play session:
//
//   play       LAUNCH YOUR CHARACTER, CAUSE MAYHEM! on a playable map
//   challenge  the selected game's objective, its bronze target, throws and time
//   daily      no level card: Daily Launch keeps its own spinner instructions
//
// A play session is a small random id kept in sessionStorage. Selecting a map
// from Play or a game from the Challenge Arena starts a fresh session; a retry,
// restart, resume, replay, camera reset or restored graphics view keeps the same
// session, so the card cannot repeat. The card waits for the neutral loading
// view to step aside before its three seconds begin, so a fast load can never
// leave the message finishing behind the loader. It never takes a touch or a
// key, so aiming is free from the first frame.
//
// The timing is the contract: the card is on screen for INTRO_MS, and the CSS
// runs one timeline that ends on that same number, so nothing is left behind.

import { challengeById, goalText } from './challenges.js';
import { launchWord } from './modes/index.js';

export const INTRO_TEXT = 'LAUNCH YOUR CHARACTER, CAUSE MAYHEM!';
export const INTRO_MS = 3000;
export const INTRO_SPARKS = 18;
export const PLAY_SESSION_KEY = 'ouch.play.session.v1';

/** The five contrasting accents the card can pick from, one at random. */
export const INTRO_ACCENTS = Object.freeze([
  Object.freeze({ id: 'blue', label: 'BLUE', color: '#3fa9ff', light: '#d6efff', mid: '#1e7bff', glow: '#7fd0ff', soft: '#3fa9ff66', faint: '#3fa9ff00' }),
  Object.freeze({ id: 'pink', label: 'PINK', color: '#ff4fd8', light: '#ffe0fa', mid: '#ff1fca', glow: '#ff8fe6', soft: '#ff4fd866', faint: '#ff4fd800' }),
  Object.freeze({ id: 'red', label: 'RED', color: '#ff4557', light: '#ffe0e3', mid: '#e01b35', glow: '#ff8f9b', soft: '#ff455766', faint: '#ff455700' }),
  Object.freeze({ id: 'green', label: 'GREEN', color: '#3ee07a', light: '#dcffe8', mid: '#12b85a', glow: '#8dffb6', soft: '#3ee07a66', faint: '#3ee07a00' }),
  Object.freeze({ id: 'yellow', label: 'YELLOW', color: '#ffd23f', light: '#fff6d1', mid: '#ffaa00', glow: '#ffe89a', soft: '#ffd23f66', faint: '#ffd23f00' }),
]);

/**
 * The first line for every Challenge Arena game, keyed by its real game id.
 * The Target Hunt line is the one change from the suggested copy: live scoring
 * pays a bystander 600, more than the 500 gold bonus panel, so the line names
 * both numbers rather than saying gold scores the most.
 */
export const CHALLENGE_FIRST_LINES = Object.freeze({
  'human-bowling': 'Knock down the pins in three frames.',
  'target-hunt': 'Break the panels. Gold pays 500; a bystander pays 600.',
  'explosive-frenzy': 'Hit a barrel and chain the blasts.',
  'splash-bullseye': 'Land closest to the centre. Best of three.',
  cannonball: 'Hit the water at top speed.',
  'deck-dash': 'Break the deck targets in two throws.',
  'wave-rider': 'Swim through the four buoys.',
  'human-pinball': 'Bounce off bumpers and hit the bonus zone.',
  'demolition-derby': 'Wreck as much as you can in one throw.',
  'park-rampage': 'Smash water park props before time runs out.',
  'airborne-assault': 'Fly through rings and land in the zone.',
  'carnival-bowling': 'Clear the carnival pins in three frames.',
  'ferris-launch': 'Fly through 1, 2, 3. Land under the wheel.',
  'teacup-landing': 'Land closest to the centre of the teacup ring.',
  'castle-demolition': 'Break the castle in one throw.',
});

const accentById = (id) => INTRO_ACCENTS.find((a) => a.id === id) || INTRO_ACCENTS[0];

/** Pick one accent with the injected random source (Math.random in the game). */
export function pickAccent(random = Math.random) {
  const r = Number(random());
  const safe = Number.isFinite(r) ? Math.max(0, Math.min(0.999999, r)) : 0;
  return INTRO_ACCENTS[Math.floor(safe * INTRO_ACCENTS.length)];
}

/**
 * Resolve the mode the page is actually in. Daily Launch owns its own spinner
 * instructions, so it never gets a level card. A map that is not playable gets
 * nothing either. A challenge uses its real game id even on a standard map.
 */
export function resolveOpeningMode({
  levelId = 'downtown',
  challenge = null,
  daily = false,
  playable = true,
} = {}) {
  if (daily) {
    return { layer: 'daily', mode: 'daily', id: 'daily', gameId: 'daily', levelId: 'daily', reason: 'own-instruction' };
  }
  if (playable === false) {
    return { layer: null, mode: 'none', id: levelId || '', gameId: '', levelId: levelId || '', reason: 'unplayable' };
  }
  const def = typeof challenge === 'string'
    ? challengeById(challenge)
    : (challenge && typeof challenge === 'object' && challenge.id ? challenge : null);
  if (def) {
    return {
      layer: 'challenge',
      mode: 'challenge',
      id: def.id,
      gameId: def.id,
      levelId: def.level || levelId || 'downtown',
      challengeId: def.id,
      def,
    };
  }
  return {
    layer: 'play',
    mode: 'play',
    id: levelId || 'downtown',
    gameId: levelId || 'downtown',
    levelId: levelId || 'downtown',
  };
}

/** The first line for a challenge: its own game id, or its brief as a fallback. */
export function challengeFirstLine(def) {
  if (!def) return '';
  return CHALLENGE_FIRST_LINES[def.id] || def.brief || def.name || goalText(def);
}

/**
 * The short second line: the actual bronze requirement from the game's own
 * rules, "CLOSER IS BETTER" for the distance targets, and the throws and time.
 */
export function openingSecondLine(def) {
  if (!def) return '';
  const parts = [goalText(def)];
  if (def.lowerIsBetter) parts.push('CLOSER IS BETTER');
  const throws = Math.max(1, Math.round(Number(def.launches) || 1));
  const word = launchWord(def.mode, throws !== 1);
  parts.push(`${throws} ${word}`);
  const seconds = Math.round(Number(def.time) || 0);
  if (seconds > 0) parts.push(`${seconds} S`);
  return parts.join(' · ');
}

/** The copy for a resolved mode, without any DOM. */
export function openingContent(info) {
  if (!info) return null;
  if (info.layer === 'play') return { title: INTRO_TEXT, subtitle: '' };
  if (info.layer === 'challenge') {
    const def = info.def || challengeById(info.gameId);
    if (!def) return null;
    return { title: challengeFirstLine(def), subtitle: openingSecondLine(def) };
  }
  return null;
}

let sessionCounter = 0;

function makeSessionId(now, random) {
  sessionCounter += 1;
  const r = Math.floor((Number(random()) || 0) * 0xffffffff).toString(36);
  return `ps-${now().toString(36)}-${r}-${sessionCounter.toString(36)}`;
}

function destinationRecord(destination = {}, { now = () => Date.now(), random = Math.random } = {}) {
  const raw = destination && typeof destination === 'object' ? destination : {};
  const challengeId = typeof raw.challenge === 'string'
    ? raw.challenge
    : (raw.challenge && raw.challenge.id) || raw.challengeId || null;
  const def = challengeId ? challengeById(challengeId) : null;
  const level = raw.level || raw.levelId || (def && def.level) || 'downtown';
  const mode = challengeId ? 'challenge' : (level === 'daily' ? 'daily' : 'play');
  const key = mode === 'challenge' ? `challenge:${challengeId}` : mode === 'daily' ? 'daily' : `play:${level}`;
  return {
    v: 1,
    id: makeSessionId(now, random),
    key,
    mode,
    levelId: level,
    challengeId: def ? def.id : (challengeId || null),
    shown: false,
    at: now(),
  };
}

function recordSummary(record) {
  if (!record) return { layer: null, mode: null, gameId: null, sessionId: null };
  return {
    layer: record.mode === 'challenge' ? 'challenge' : record.mode === 'daily' ? 'daily' : 'play',
    mode: record.mode,
    gameId: record.challengeId || record.levelId,
    sessionId: record.id,
  };
}

/**
 * The opening-instruction owner.
 *
 * Everything it needs is injected (`doc`, `schedule`, `cancel`, `onSound`,
 * `storage`, `random`), so a test can prove the copy, the accents, the session
 * guard and the three seconds without a browser.
 */
export function createLevelIntro({
  doc = typeof document === 'undefined' ? null : document,
  ms = INTRO_MS,
  onSound = null,
  schedule = (fn, wait) => setTimeout(fn, wait),
  cancel = (id) => clearTimeout(id),
  // the card is mounted inside the app's own container, after the canvas: a
  // fixed element beside a WebGL canvas can end up under the canvas layer, and
  // inside the container there is no doubt about the order
  mount = null,
  storage = null,
  sessionKey = PLAY_SESSION_KEY,
  random = Math.random,
  now = () => Date.now(),
} = {}) {
  let card = null;
  let timer = 0;
  let pending = null;
  let memorySession = null;
  let shownSessionId = null;
  let current = null;
  let last = null;

  function readSession() {
    if (storage) {
      try {
        const raw = storage.getItem(sessionKey);
        if (raw) {
          const value = typeof raw === 'string' ? JSON.parse(raw) : raw;
          if (value && typeof value === 'object' && value.v === 1 && value.id) return value;
        }
      } catch (e) { /* corrupt or locked storage: use memory below */ }
    }
    return memorySession;
  }

  function writeSession(record) {
    memorySession = record;
    last = record;
    if (storage) {
      try {
        storage.setItem(sessionKey, JSON.stringify(record));
        return true;
      } catch (e) { /* private mode: the session still holds in memory */ }
    }
    return false;
  }

  function removeSession() {
    memorySession = null;
    last = null;
    if (storage) {
      try {
        if (typeof storage.removeItem === 'function') storage.removeItem(sessionKey);
        else storage.setItem(sessionKey, '');
      } catch (e) { /* nothing to remove */ }
    }
  }

  /**
   * One span per letter, so each one can arrive on its own beat, grouped into
   * whole words: a letter may light up on its own, but no word may break in the
   * middle of itself across a line.
   */
  function word(text) {
    const line = doc.createElement('div');
    line.className = 'li-word';
    let index = 0;
    for (const chunkText of String(text).split(' ')) {
      const chunk = doc.createElement('span');
      chunk.className = 'li-chunk';
      for (const ch of chunkText) {
        const span = doc.createElement('span');
        span.className = 'li-letter';
        span.textContent = ch;
        span.style.setProperty('--i', String(index));
        chunk.appendChild(span);
        index += 1;
      }
      line.appendChild(chunk);
      // a real space between the words: a flex row collapses a whitespace node,
      // so the line looks the same, but the text still reads as whole words
      if (doc.createTextNode) line.appendChild(doc.createTextNode(' '));
    }
    return line;
  }

  function subline(text) {
    const line = doc.createElement('div');
    line.className = 'li-sub';
    line.textContent = text;
    return line;
  }

  function build(title, subtitle, accent, layer) {
    const long = String(title).length > 38;
    const wrap = doc.createElement('div');
    wrap.className = `level-intro show${long ? ' li-long' : ''}${layer === 'challenge' ? ' is-challenge' : ''}`;
    wrap.setAttribute('data-accent', accent.id);
    wrap.setAttribute('aria-hidden', 'true');
    wrap.setAttribute('role', 'presentation');
    wrap.style.setProperty('--li-accent', accent.color);
    wrap.style.setProperty('--li-accent-light', accent.light);
    wrap.style.setProperty('--li-accent-mid', accent.mid);
    wrap.style.setProperty('--li-accent-glow', accent.glow);
    wrap.style.setProperty('--li-accent-soft', accent.soft);
    wrap.style.setProperty('--li-accent-faint', accent.faint);

    const burst = doc.createElement('div');
    burst.className = 'li-burst';
    wrap.appendChild(burst);

    const streak = doc.createElement('div');
    streak.className = 'li-streak';
    wrap.appendChild(streak);

    wrap.appendChild(word(title));
    if (subtitle) wrap.appendChild(subline(subtitle));

    const sparks = doc.createElement('div');
    sparks.className = 'li-sparks';
    for (let i = 0; i < INTRO_SPARKS; i += 1) {
      const spark = doc.createElement('i');
      // the angle, the delay and the reach of each piece of debris
      spark.style.setProperty('--a', `${Math.round((i / INTRO_SPARKS) * 360)}deg`);
      spark.style.setProperty('--d', `${(i % 6) * 45}ms`);
      spark.style.setProperty('--s', `${0.7 + (i % 4) * 0.22}`);
      spark.style.setProperty('--t', `${1 + (i % 3) * 240}ms`);
      sparks.appendChild(spark);
    }
    wrap.appendChild(sparks);

    return wrap;
  }

  function hide() {
    if (timer) {
      cancel(timer);
      timer = 0;
    }
    if (card && card.remove) card.remove();
    card = null;
  }

  function showCard(options = {}) {
    const opts = typeof options === 'string' ? { levelId: options } : (options && typeof options === 'object' ? options : {});
    const info = resolveOpeningMode(opts);

    // Daily Launch keeps its own spinner instructions; an unplayable map gets
    // nothing. Both take down any level card still on screen, so one layer at
    // a time is the rule.
    if (info.layer !== 'play' && info.layer !== 'challenge') {
      pending = null;
      hide();
      current = {
        layer: info.layer,
        mode: info.mode,
        gameId: info.gameId || null,
        title: '',
        subtitle: '',
        accent: null,
        accentColor: null,
        sessionId: null,
        reason: info.reason || '',
      };
      return false;
    }

    // the three seconds must not run behind the neutral loading view: hold the
    // request and let reveal() start it when the destination is visible
    if (opts.defer) {
      pending = opts;
      hide();
      return false;
    }
    pending = null;

    if (!doc || !doc.body) return false;

    // another instruction layer (the Daily Launch spinner card) is open: never
    // stack a second one over it
    const bodyClasses = doc.body.classList;
    if (bodyClasses && typeof bodyClasses.contains === 'function' && bodyClasses.contains('daily-intro-open')) {
      hide();
      current = { layer: 'daily', mode: 'daily', gameId: 'daily', title: '', subtitle: '', accent: null, accentColor: null, sessionId: null, reason: 'daily-layer-open' };
      return false;
    }

    const key = info.layer === 'challenge' ? `challenge:${info.gameId}` : `play:${info.levelId}`;
    let record = readSession();
    if (!record || record.key !== key || !record.id) {
      record = destinationRecord({ levelId: info.levelId, challenge: info.layer === 'challenge' ? info.gameId : null }, { now, random });
      writeSession(record);
    }
    // this session has already shown its instruction: a retry, a restart, a
    // resume, a replay, a camera reset or a graphics restore never lands again
    if (record.shown === true) {
      current = { ...recordSummary(record), title: '', subtitle: '', accent: null, accentColor: null, reason: 'same-session' };
      return false;
    }
    if (card && shownSessionId === record.id) return false;

    const content = openingContent(info);
    if (!content) { hide(); return false; }
    const accent = pickAccent(random);

    hide();
    card = build(content.title, content.subtitle, accent, info.layer);
    const host = mount || (doc.getElementById && doc.getElementById('app')) || doc.body;
    host.appendChild(card);
    record.shown = true;
    writeSession(record);
    shownSessionId = record.id;
    current = {
      ...recordSummary(record),
      title: content.title,
      subtitle: content.subtitle,
      accent: accent.id,
      accentColor: accent.color,
      reason: '',
    };

    if (onSound) {
      try { onSound(); } catch (e) { /* the picture matters more than the sound */ }
    }
    if (card.addEventListener) {
      card.addEventListener('animationend', (event) => {
        // the card's own exit is the last thing on the timeline: when it ends,
        // the three seconds are up, whatever the page was doing
        if (event && event.animationName === 'li-out' && event.target === card) hide();
      });
    }
    // a backstop in case the animation never reports (a hidden tab, a browser
    // that dropped the event): the card is gone either way
    timer = schedule(() => {
      timer = 0;
      hide();
    }, ms + 400);
    return true;
  }

  /**
   * Start a brand-new play session for a selected destination. Play and the
   * Challenge Arena call this when the player picks a map or a game; retries,
   * restarts, resumes, replays and restores do not.
   */
  function beginFreshSession(destination = {}) {
    const record = destinationRecord(destination, { now, random });
    writeSession(record);
    shownSessionId = null;
    pending = null;
    hide();
    return record.id;
  }

  return {
    text: INTRO_TEXT,
    ms,

    /**
     * Request the opening instruction for the resolved mode. A deferred
     * request (the loading view is still up) waits for reveal(). Returns true
     * only when the card actually went up.
     */
    show: showCard,
    open: showCard,

    /** The destination is visible: start a held opening now, if there is one. */
    reveal() {
      if (!pending) return false;
      const opts = pending;
      pending = null;
      return showCard({ ...opts, defer: false });
    },

    /** New play session, fresh id. */
    beginFreshSession,

    /** Take it down at once (a quit, a level switch, a test). */
    hide,

    /** A tap skips the card: same thing as hide, named for the tap. */
    skip: hide,

    showing: () => !!card,

    /** Everything a diagnostic or test needs to read back. */
    info: () => ({
      layer: current ? current.layer : null,
      mode: current ? current.mode : null,
      gameId: current ? current.gameId : null,
      title: current ? current.title : '',
      subtitle: current ? current.subtitle : '',
      text: current && current.title ? current.title : INTRO_TEXT,
      accent: current ? current.accent : null,
      accentColor: current ? current.accentColor : null,
      accentLabel: current && current.accent ? accentById(current.accent).label : null,
      sessionId: current ? current.sessionId : (last ? last.id : null),
      sessionKey: last ? last.key : null,
      reason: current ? current.reason || '' : '',
      pending: !!pending,
      showing: !!card,
      ms,
      accents: INTRO_ACCENTS.map((a) => a.id),
    }),

    /** Forget the session and the card, so the next show() lands again (test). */
    reset() {
      hide();
      pending = null;
      current = null;
      shownSessionId = null;
      removeSession();
    },
  };
}

/** Phase 18 name: the same single owner, described by what it owns now. */
export const createOpeningInstructions = createLevelIntro;
