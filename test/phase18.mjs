// PHASE 18 — give each game mode the right opening instructions.
//
// One owner resolves the mode and the fresh play-session id. This test covers:
//   - the 15 Challenge Arena game ids, real rules and existing localisation
//   - standard Play on the three maps and Daily Launch's own spinner card
//   - the five random accents and one instruction layer at a time
//   - session behaviour: fresh Play shows, retry/restart/resume/replay/restore do not
//   - deferred reveal: the three seconds never run behind the loading view
//   - aiming is never blocked by the card
import { readFileSync } from 'node:fs';

let pass = 0;
let fail = 0;
const ok = (cond, m) => { if (cond) pass += 1; else { fail += 1; console.log('  FAIL:', m); } };

const {
  createLevelIntro, INTRO_TEXT, INTRO_MS, INTRO_ACCENTS, CHALLENGE_FIRST_LINES,
  resolveOpeningMode, openingContent, openingSecondLine, challengeFirstLine,
} = await import('../src/intro.js');
const { CHALLENGES, challengeById, goalText } = await import('../src/challenges.js');
const { launchWord } = await import('../src/challengeRules.js');

const FIFTEEN = [
  'human-bowling', 'target-hunt', 'explosive-frenzy', 'splash-bullseye', 'cannonball',
  'deck-dash', 'wave-rider', 'human-pinball', 'demolition-derby', 'park-rampage',
  'airborne-assault', 'carnival-bowling', 'ferris-launch', 'teacup-landing', 'castle-demolition',
];

// --- the 15 Challenge Arena games ----------------------------------------------
ok(CHALLENGES.length === 15, `the arena holds 15 games (${CHALLENGES.length})`);
ok(FIFTEEN.every((id) => !!challengeById(id)), 'all 15 ids resolve to real challenge definitions');
ok(Object.keys(CHALLENGE_FIRST_LINES).sort().join(',') === FIFTEEN.slice().sort().join(','),
  'all 15 ids have a first line, keyed by the real game id');

for (const id of FIFTEEN) {
  const def = challengeById(id);
  const info = resolveOpeningMode({ levelId: def.level, challenge: def });
  ok(info.layer === 'challenge', `${id}: resolves as a challenge, even on ${def.level}`);
  ok(info.gameId === id, `${id}: keeps its real game id`);
  const copy = openingContent(info);
  ok(copy && copy.title === CHALLENGE_FIRST_LINES[id], `${id}: shows its own objective first line`);
  ok(copy.title && copy.title.length >= 12, `${id}: first line is a real instruction`);
  const sub = copy.subtitle;
  ok(sub.includes(goalText(def)), `${id}: second line names the actual bronze requirement (${goalText(def)})`);
  const throws = Math.max(1, Math.round(def.launches || 1));
  const word = launchWord(def.mode, throws !== 1);
  ok(sub.includes(`${throws} ${word}`), `${id}: second line names remaining throws (${throws} ${word})`);
  ok(sub.includes(`${Math.round(def.time)} S`), `${id}: second line names the time (${Math.round(def.time)} S)`);
  if (def.lowerIsBetter) ok(sub.includes('CLOSER IS BETTER'), `${id}: distance target says closer is better`);
  else ok(!sub.includes('CLOSER IS BETTER'), `${id}: non-distance target does not say closer is better`);
  ok(openingSecondLine(def) === sub, `${id}: second line is generated from the def, not hard-coded`);
}

// the one copy change: live scoring pays a bystander 600, more than gold 500
const huntLine = CHALLENGE_FIRST_LINES['target-hunt'];
ok(!/gold scores the most/i.test(huntLine), 'Target Hunt no longer says gold scores the most');
ok(/500/.test(huntLine) && /600/.test(huntLine), 'Target Hunt names the live gold (500) and bystander (600) values');

// first lines match the requested copy, with only the Target Hunt adjustment
const EXACT = {
  'human-bowling': 'Knock down the pins in three frames.',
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
};
for (const [id, text] of Object.entries(EXACT)) {
  ok(CHALLENGE_FIRST_LINES[id] === text, `${id}: first line matches the requested wording`);
}

// --- standard Play and Daily Launch --------------------------------------------
for (const levelId of ['downtown', 'waterpark', 'themepark']) {
  const info = resolveOpeningMode({ levelId });
  ok(info.layer === 'play' && info.gameId === levelId, `${levelId}: standard Play resolves as play`);
  const copy = openingContent(info);
  ok(copy.title === INTRO_TEXT, `${levelId}: standard Play shows the existing words`);
  ok(copy.subtitle === '', `${levelId}: standard Play has no second line`);
}
ok(resolveOpeningMode({ levelId: 'themepark', playable: false }).layer === null, 'an unplayable map gets no opening');
ok(openingContent(resolveOpeningMode({ levelId: 'themepark', playable: false })) === null, 'an unplayable map has no copy');

const daily = resolveOpeningMode({ levelId: 'daily', daily: true });
ok(daily.layer === 'daily', 'Daily Launch resolves as its own daily layer');
ok(openingContent(daily) === null, 'Daily Launch never gets the generic or challenge level card');
ok(resolveOpeningMode({ levelId: 'daily', daily: true, playable: true }).layer === 'daily', 'Daily Launch is still excluded from the level card');

const menuSrc = readFileSync(new URL('../src/menu.js', import.meta.url), 'utf8');
const dailyPrizeSrc = readFileSync(new URL('../src/dailyPrize.js', import.meta.url), 'utf8');
ok(menuSrc.includes('data-screen="daily-launch"') && menuSrc.includes('PULL BACK TO AIM') && menuSrc.includes('STEER AS YOU FALL') && menuSrc.includes('LAND ON A PRIZE'),
  'Daily Launch keeps its spinner-specific four-step instruction');
ok(menuSrc.includes('Land on the wheel to win Ouch Bucks.'), 'Daily Launch keeps its wheel line');
ok(dailyPrizeSrc.includes('AIM. LAUNCH. STEER. WIN!') && dailyPrizeSrc.includes('LAUNCH NOW'),
  'Daily Launch keeps its own opening card copy');

// --- accents, DOM layer and one-at-a-time -------------------------------------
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
    appendChild(child) { this.children.push(child); return child; },
    remove() {
      const at = doc.body.children.indexOf(this);
      if (at >= 0) doc.body.children.splice(at, 1);
    },
    get text() { return this.textContent + this.children.map((c) => c.text).join(''); },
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
function makeOwner(extra = {}) {
  const doc = extra.doc || fakeDoc();
  const storage = extra.storage || mapStorage();
  const timers = new Map();
  let n = 0;
  let sound = 0;
  const intro = createLevelIntro({
    doc,
    storage,
    random: extra.random || (() => 0),
    onSound: () => {
      sound += 1;
      if (extra.onSound) extra.onSound();
    },
    schedule: (fn, wait) => { n += 1; timers.set(n, { fn, wait }); return n; },
    cancel: (id) => timers.delete(id),
  });
  return { intro, doc, storage, timers, sound: () => sound };
}

{
  // each of the five accents can land, and only one card/layer exists at a time
  const seen = [];
  for (let i = 0; i < 5; i += 1) {
    const { intro, doc, storage } = makeOwner({ random: () => i / 5 });
    intro.beginFreshSession({ level: 'downtown' });
    ok(intro.show({ levelId: 'downtown' }) === true, `accent ${i}: card shows`);
    const card = doc.body.children.find((c) => c.className.includes('level-intro'));
    ok(card && card.attrs['data-accent'] === INTRO_ACCENTS[i].id, `accent ${i}: picks ${INTRO_ACCENTS[i].id}`);
    ok(card.style.values['--li-accent'] === INTRO_ACCENTS[i].color, `accent ${i}: sets the accent colour`);
    seen.push(card.attrs['data-accent']);
    ok(storage.map.get('ouch.play.session.v1') !== undefined, `accent ${i}: session is stored`);
    intro.hide();
  }
  ok(seen.join(',') === 'blue,pink,red,green,yellow', 'all five accents can be chosen');

  const { intro, doc } = makeOwner({ random: () => 0 });
  intro.beginFreshSession({ level: 'downtown' });
  ok(intro.show({ levelId: 'downtown' }) === true, 'play card goes up');
  // a challenge request replaces the layer instead of stacking two
  intro.beginFreshSession({ level: 'downtown', challenge: 'human-bowling' });
  ok(intro.show({ levelId: 'downtown', challenge: challengeById('human-bowling') }) === true, 'challenge card shows');
  const cards = doc.body.children.filter((c) => c.className.includes('level-intro'));
  ok(cards.length === 1, 'exactly one instruction layer is on screen');
  ok(cards[0].children.some((c) => c.className === 'li-sub' && c.textContent.includes('SCORE 20 PTS')),
    'challenge card carries its bronze second line');
  // Daily Launch takes any level card down and never puts another up
  ok(intro.show({ levelId: 'daily', daily: true }) === false, 'Daily Launch does not show a level card');
  ok(doc.body.children.length === 0, 'the old level card is removed when Daily owns the layer');
  intro.hide();
}

{
  // a Daily card that is open in the document is another layer: never stack over it
  const { intro, doc } = makeOwner();
  doc.body.classList.add('daily-intro-open');
  ok(intro.show({ levelId: 'downtown' }) === false, 'no level card over the Daily intro card');
  ok(doc.body.children.length === 0, 'and nothing was added');
  doc.body.classList.remove('daily-intro-open');
  ok(intro.show({ levelId: 'downtown' }) === true, 'once Daily is closed, play can show its card');
  intro.hide();
}

// --- session behaviour ---------------------------------------------------------
{
  const { intro, doc, storage, timers, sound } = makeOwner();
  const firstId = intro.beginFreshSession({ level: 'downtown', challenge: null });
  ok(intro.show({ levelId: 'downtown' }) === true, 'Play shows the card');
  ok(intro.info().sessionId === firstId, 'card uses the fresh play-session id');
  ok(intro.info().layer === 'play' && intro.info().title === INTRO_TEXT, 'info reports the play layer and line');
  ok(doc.body.children.length === 1, 'one card');
  ok(sound() === 1, 'one sting');
  intro.hide();

  // retry / restart / resume / replay / camera reset / graphics restore: same session
  for (const what of ['retry', 'restart', 'resume', 'camera reset', 'Replay', 'graphics restoration']) {
    ok(intro.show({ levelId: 'downtown' }) === false, `same session does not repeat on ${what}`);
  }
  ok(doc.body.children.length === 0, 'nothing appears on any repeated entry');

  // Choosing the same level from Play again makes a new session and shows again
  const secondId = intro.beginFreshSession({ level: 'downtown', challenge: null });
  ok(secondId !== firstId, 'Play again creates a fresh session id');
  ok(intro.show({ levelId: 'downtown' }) === true, 'the card shows again for the fresh session');
  ok(intro.info().sessionId === secondId, 'and carries the new session id');
  ok(sound() === 2, 'with a fresh sting');
  intro.hide();

  // Same standard map, different Challenge Arena game: a fresh game session
  const bowl = challengeById('human-bowling');
  const bowlId = intro.beginFreshSession({ level: 'downtown', challenge: bowl.id });
  ok(intro.show({ levelId: 'downtown', challenge: bowl }) === true, 'challenge objective shows on the standard street map');
  ok(intro.info().gameId === 'human-bowling', 'the real game id is reported');
  ok(intro.info().title === CHALLENGE_FIRST_LINES['human-bowling'], 'challenge shows its own line');
  ok(intro.info().subtitle.includes('SCORE 20 PTS') && intro.info().subtitle.includes('6 BALLS') && intro.info().subtitle.includes('150 S'),
    'challenge second line has bronze, balls and time');
  ok(intro.info().layer === 'challenge', 'info reports the challenge layer');
  intro.hide();
  ok(intro.show({ levelId: 'downtown', challenge: bowl }) === false, 'challenge retry in the same session does not repeat');
  ok(intro.show({ levelId: 'downtown', challenge: challengeById('target-hunt') }) === true,
    'next game gets a fresh session and its own objective');
  ok(intro.info().title === CHALLENGE_FIRST_LINES['target-hunt'], 'next game shows its own line');
  ok(intro.info().gameId === 'target-hunt', 'next game keeps its real id');
  intro.hide();
  ok(storage.map.get('ouch.play.session.v1').includes('challenge:target-hunt'), 'session record names the challenge destination');
}

{
  // an unplayable map gets no card and does not burn the session
  const { intro, doc, storage } = makeOwner();
  ok(intro.show({ levelId: 'themepark', playable: false }) === false, 'unplayable map shows nothing');
  ok(doc.body.children.length === 0, 'no card on an unplayable map');
  ok(!storage.map.has('ouch.play.session.v1'), 'an unplayable map does not record a shown session');
  ok(intro.show({ levelId: 'themepark', playable: true }) === true, 'once playable, the map shows its card');
  intro.hide();
}

{
  // deferred reveal: held while the loading view is up, then a full three seconds
  const { intro, doc, timers, sound } = makeOwner();
  const id = intro.beginFreshSession({ level: 'waterpark', challenge: null });
  ok(intro.show({ levelId: 'waterpark', defer: true }) === false, 'deferred request does not show behind loading');
  ok(doc.body.children.length === 0, 'nothing is mounted during loading');
  ok(intro.info().pending === true, 'the owner holds the request');
  ok(intro.show({ levelId: 'waterpark', defer: true }) === false, 'a second deferred call does not stack');
  ok(sound() === 0, 'no sting behind loading');
  ok(intro.reveal() === true, 'reveal starts the held opening when the map is visible');
  ok(doc.body.children.length === 1, 'the card is on screen after reveal');
  ok(timers.size === 1 && [...timers.values()][0].wait === INTRO_MS + 400,
    'the full three-second timer starts only at reveal');
  ok(sound() === 1, 'the sting plays with the visible card');
  ok(intro.info().sessionId === id, 'the deferred card uses the prepared session id');
  intro.hide();
}

{
  // a retry reload keeps the session record: no repeat; fresh Play shows
  const storage = mapStorage();
  const first = makeOwner({ storage });
  first.intro.beginFreshSession({ level: 'downtown' });
  ok(first.intro.show({ levelId: 'downtown' }) === true, 'first load shows');
  first.intro.hide();
  const reload = makeOwner({ storage });
  ok(reload.intro.show({ levelId: 'downtown' }) === false, 'same session after reload does not repeat');
  reload.intro.beginFreshSession({ level: 'downtown' });
  ok(reload.intro.show({ levelId: 'downtown' }) === true, 'fresh Play after reload shows again');
  reload.intro.hide();
}

// --- integration guards in the real app ---------------------------------------
const mainSrc = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
const cssSrc = readFileSync(new URL('../style.css', import.meta.url), 'utf8');
ok(!mainSrc.includes('SHOWS_LEVEL_INTRO'), 'main no longer has a single generic-only flag');
ok(!mainSrc.includes('ouch.intro.seen'), 'the old device-wide seen key is gone');
ok(!mainSrc.includes('onIntroSkip') && !mainSrc.includes("addEventListener('pointerdown', onIntroSkip"),
  'the card does not intercept pointerdown: aiming is never blocked');
ok(mainSrc.includes('levelIntro.reveal()') && mainSrc.includes('completeRouteEntry'), 'the held card is revealed after the route entry');
ok(/setRouteOverlay\(false\);\s*\/\/ start a held opening[\s\S]*?levelIntro\.reveal\(\);/.test(mainSrc),
  'reveal comes after the loading overlay is removed');
ok(mainSrc.includes('levelIntro.beginFreshSession') && mainSrc.includes('launchChallenge'), 'Play and Challenge Arena create fresh sessions');
ok(mainSrc.includes("window.sessionStorage") && !mainSrc.includes('introStore = window.localStorage'), 'play session lives in sessionStorage');
ok(/\.level-intro \{[\s\S]*?pointer-events: none;/.test(cssSrc), 'the card layer is pointer-transparent');
const introBlock = cssSrc.match(/\.level-intro \{([\s\S]*?)\n\}/);
ok(introBlock && /background:\s*none;/.test(introBlock[1]), 'the card layer has no full-screen background flash');
ok(cssSrc.includes('--li-accent') && cssSrc.includes('li-sub') && cssSrc.includes('li-slam') && cssSrc.includes('li-out'),
  'the CSS keeps the pop and fade and carries the accent and second line');

console.log(`\nphase18: ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
