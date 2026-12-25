// SECTION 14 / PHASE 18: the opening instructions (single owner).
//
// The normal-play wording is fixed, the time on screen is exactly three seconds,
// and the card appears once per fresh play session — never for a retry, a
// restart, a resume, a replay or a restored graphics view. The mode and the
// accents are checked here; test/phase18.mjs checks all 15 Challenge Arena games
// and Daily Launch.

let failures = 0;
const fail = (m) => { failures += 1; console.log('  FAIL:', m); };
const ok = (cond, m) => { if (!cond) fail(m); };

const {
  createLevelIntro, createOpeningInstructions, INTRO_TEXT, INTRO_MS, INTRO_SPARKS,
  INTRO_ACCENTS, pickAccent,
} = await import('../src/intro.js');

// --- the wording, to the letter -------------------------------------------------
ok(createOpeningInstructions === createLevelIntro, 'the Phase 18 owner is the same single owner');
ok(INTRO_TEXT === 'LAUNCH YOUR CHARACTER, CAUSE MAYHEM!', `the play card reads exactly "LAUNCH YOUR CHARACTER, CAUSE MAYHEM!" (${INTRO_TEXT})`);
ok(INTRO_TEXT === INTRO_TEXT.toUpperCase(), 'the play card is set in capitals');
ok(INTRO_MS === 3000, `the card is on screen for exactly three seconds (${INTRO_MS} ms)`);
ok(INTRO_SPARKS >= 12, 'the card throws a handful of debris, not one spark');
ok(INTRO_ACCENTS.map((a) => a.id).join(',') === 'blue,pink,red,green,yellow',
  'the five accents are blue, pink, red, green and yellow');
ok(new Set(INTRO_ACCENTS.map((a) => a.color)).size === 5, 'every accent has its own colour');

// --- a small page, so the card can be built without a browser -------------------
function fakeDoc() {
  const make = (tag) => ({
    tag,
    className: '',
    textContent: '',
    children: [],
    attrs: {},
    style: { values: {}, setProperty(k, v) { this.values[k] = v; } },
    setAttribute(k, v) { this.attrs[k] = v; },
    addEventListener(type, fn) { this.listener = { type, fn }; },
    dispatched: null,
    appendChild(child) { this.children.push(child); return child; },
    remove() {
      const at = doc.body.children.indexOf(this);
      if (at >= 0) doc.body.children.splice(at, 1);
    },
    get text() {
      return this.textContent + this.children.map((c) => c.text).join('');
    },
  });
  const body = make('body');
  const classes = new Set();
  body.classList = {
    add: (...c) => c.forEach((x) => classes.add(x)),
    remove: (...c) => c.forEach((x) => classes.delete(x)),
    contains: (c) => classes.has(c),
  };
  const doc = {
    body,
    classes,
    createElement: make,
    getElementById: () => null,
    createTextNode: (text) => ({ textContent: text, className: '', children: [], style: { setProperty() {} }, get text() { return text; } }),
  };
  return doc;
}

function mapStorage() {
  const map = new Map();
  return {
    map,
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: (k) => { map.delete(k); },
  };
}

{
  const doc = fakeDoc();
  const storage = mapStorage();
  const timers = new Map();
  let n = 0;
  let sound = 0;
  const intro = createLevelIntro({
    doc,
    storage,
    random: () => 0,
    onSound: () => { sound += 1; },
    schedule: (fn, wait) => { n += 1; timers.set(n, { fn, wait }); return n; },
    cancel: (id) => timers.delete(id),
  });

  ok(doc.body.children.length === 0, 'nothing is on screen before the level starts');

  const first = intro.show({ levelId: 'themepark' });
  ok(first === true, 'entering a playable map puts the card up');
  ok(doc.body.children.length === 1, 'exactly one card');
  const card = doc.body.children[0];
  ok(card.className.includes('level-intro'), 'the card has its own layer');
  ok(card.className.includes('show'), 'and it is shown, so its animation runs');
  ok(card.attrs['data-accent'] === 'blue', `one random accent is applied (${card.attrs['data-accent']})`);
  ok(card.style.values['--li-accent'] === INTRO_ACCENTS[0].color, 'the accent colour reaches the CSS variable');
  const line = card.children.find((c) => c.className === 'li-word');
  ok(line.children.map((c) => c.text).join('').trim().replace(/\s+/g, ' ') === INTRO_TEXT, `the whole card reads "${INTRO_TEXT}"`);
  ok(!card.children.some((c) => c.className === 'li-sub'), 'normal play has no second line');
  ok(sound === 1, 'the card lands with its own sound, once');

  const words = line.children.filter((c) => c.className === 'li-chunk');
  ok(words.length === INTRO_TEXT.split(' ').length, 'every word is its own box, so no word breaks across a line');
  ok(words.every((w) => w.children.every((c) => c.className === 'li-letter')),
    'and every letter inside it is its own element, so they can light up on their own beats');
  ok(words.reduce((n, w) => n + w.children.length, 0) === INTRO_TEXT.replace(/ /g, '').length,
    'no letter is missing');
  ok(card.children.some((c) => c.className === 'li-sparks' && c.children.length === INTRO_SPARKS),
    'the impact throws its debris');
  ok(card.children.some((c) => c.className === 'li-burst'), 'and pops locally');

  // the clock: three seconds, and not a millisecond more
  const timer = [...timers.values()][0];
  ok(timer && timer.wait === INTRO_MS + 400, `the backstop timer gives the animation its ${INTRO_MS} ms first (${timer && timer.wait})`);
  ok(card.listener && card.listener.type === 'animationend',
    'the card leaves when its own exit animation ends, so a busy frame cannot stretch the three seconds');

  // retry/restart/resume/replay/restore ask for the same session again: refused
  ok(intro.show({ levelId: 'themepark' }) === false, 'the same session cannot show the card twice');
  ok(doc.body.children.length === 1, 'and no second card is made');

  // the exit animation ends: the card goes at once
  card.listener.fn({ animationName: 'li-out', target: card });
  ok(doc.body.children.length === 0, 'when the exit animation ends the card is gone');
  ok(intro.showing() === false, 'and it knows it is gone');

  // a different map loads: a different destination is a fresh session
  ok(intro.show({ levelId: 'waterpark' }) === true, 'a new map shows the card again');
  ok(sound === 2, 'with its sound again');
  intro.hide();
  ok(doc.body.children.length === 0, 'leaving a level takes the card down at once');
  ok(timers.size === 0 || [...timers.values()].every((t) => t.wait === INTRO_MS), 'no stray timer is left behind');

  // and resets are clean
  intro.reset();
  ok(intro.show({ levelId: 'themepark' }) === true, 'a fresh load shows the card');
  intro.hide();
}

// --- the sound is not allowed to break the card --------------------------------
{
  const doc = fakeDoc();
  const intro = createLevelIntro({
    doc,
    onSound: () => { throw new Error('audio is not ready'); },
    schedule: () => 1,
    cancel: () => {},
  });
  ok(intro.show({ levelId: 'downtown' }) === true, 'a sound that fails still leaves the card on screen');
  intro.hide();
}

// --- nothing to draw into is not a crash --------------------------------------
{
  const intro = createLevelIntro({ doc: null });
  ok(intro.show({ levelId: 'downtown' }) === false, 'without a page the card is skipped, not thrown');
  ok(intro.showing() === false, 'and nothing claims to be showing');
}

// --- skip, accents, and the session record across loads ------------------------
{
  const doc = fakeDoc();
  const intro = createLevelIntro({ doc, schedule: () => 1, cancel: () => {} });
  ok(intro.show({ levelId: 'themepark' }) === true, 'the card goes up');
  ok(intro.showing() === true, 'and stays up');
  intro.skip();
  ok(intro.showing() === false, 'a skip puts it away at once');
  ok(doc.body.children.length === 0, 'and takes the card off the screen');
}

{
  const ids = [];
  for (let i = 0; i < 5; i += 1) ids.push(pickAccent(() => i / 5).id);
  ok(ids.join(',') === 'blue,pink,red,green,yellow', 'random pick can choose each of the five accents');
  ok(pickAccent(() => 1).id === 'yellow', 'a random value of 1 clamps to the last accent');
  ok(pickAccent(() => -1).id === 'blue', 'a bad random value falls back safely');
}

{
  const doc = fakeDoc();
  const storage = mapStorage();
  const first = createLevelIntro({ doc, storage, schedule: () => 1, cancel: () => {} });
  ok(first.show({ levelId: 'waterpark' }) === true, 'the first visit shows the card');
  const firstSession = first.info().sessionId;
  ok(!!firstSession, 'a fresh play-session id is recorded');
  first.hide();

  const second = createLevelIntro({ doc, storage, schedule: () => 1, cancel: () => {} });
  ok(second.show({ levelId: 'waterpark' }) === false, 'coming back in the same session does not replay it');
  ok(doc.body.children.length === 0, 'nothing is put on screen');
  ok(second.show({ levelId: 'themepark' }) === true, 'a different map shows its card once');
  second.hide();

  // Selecting the same level from Play again is a fresh session and shows again
  const freshId = second.beginFreshSession({ level: 'waterpark', challenge: null });
  ok(freshId !== firstSession, 'choosing the same level again creates a fresh session id');
  ok(second.show({ levelId: 'waterpark' }) === true, 'and the card shows again for that fresh session');
  second.hide();

  // locked storage is not a crash, and the in-memory session still guards repeats
  const locked = { getItem: () => { throw new Error('no'); }, setItem: () => { throw new Error('no'); } };
  const third = createLevelIntro({ doc, storage: locked, schedule: () => 1, cancel: () => {} });
  ok(third.show({ levelId: 'downtown' }) === true, 'a locked storage still shows the card');
  ok(third.show({ levelId: 'downtown' }) === false, 'and the in-memory session still refuses a repeat');
  third.hide();
}

console.log(failures === 0
  ? 'OK: the opening card reads exactly right, shows once per play session and lasts exactly three seconds'
  : `FAILED: ${failures} intro check(s)`);
if (failures) process.exit(1);
