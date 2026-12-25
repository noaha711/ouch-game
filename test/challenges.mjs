// CHALLENGE ARENA, the parts that do not need a renderer: the shelf of games,
// the medal rules, the save record and the payouts.
import assert from 'node:assert/strict';

// a browser-shaped store, so the same save slot the game uses can run here
const mem = new Map();
globalThis.localStorage = {
  getItem: (k) => (mem.has(k) ? mem.get(k) : null),
  setItem: (k, v) => mem.set(k, String(v)),
  removeItem: (k) => mem.delete(k),
  clear: () => mem.clear(),
};

const {
  CHALLENGES, CUPS, CHALLENGE_BY_ID, challengeById, challengesInCup, nextChallenge,
  medalFor, bestValue, formatValue, goalText, createChallengeStore, arenaSpecs,
  ringSpec, countKnocked, knockedOut, MEDALS, CUP_BONUS, FEATURED_BONUS, CHALLENGE_KEY,
  featuredChallenge, dayStamp, MISSIONS, ACHIEVEMENTS, GAME_ART, rotationSlots,
  missionDone, missionsForGame, weekKey, monthKey, markerSpecs, zoneSpec,
} = await import('../src/challenges.js');

// A date whose three rotation picks are none of the games the payout tests use,
// so a medal test is never disturbed by a rotation bonus. Found by scanning, not
// guessed, because the picks walk the shelf deterministically.
const QUIET_DATE = (() => {
  const used = new Set(['human-bowling', 'target-hunt', 'explosive-frenzy', 'splash-bullseye', 'cannonball', 'deck-dash']);
  for (let i = 0; i < 800; i += 1) {
    const d = new Date(2026, 0, 1 + i, 12, 0, 0);
    if (rotationSlots(d).every((s) => !used.has(s.game.id))) return d;
  }
  throw new Error('no quiet date');
})();

// ...and a date whose daily pick really is Human Bowling, for the rotation test.
const BOWLING_DAY = (() => {
  for (let i = 0; i < 400; i += 1) {
    const d = new Date(2026, 0, 1 + i, 12, 0, 0);
    if (rotationSlots(d)[0].game.id === 'human-bowling') return d;
  }
  throw new Error('no bowling day');
})();

let pass = 0;
let fail = 0;
function check(name, fn) {
  try {
    fn();
    pass += 1;
  } catch (e) {
    fail += 1;
    console.error(`FAIL ${name}: ${e.message}`);
  }
}

/* ------------------------------------------------------------- the shelf */

check('fifteen challenges across four cups', () => {
  assert.equal(CUPS.length, 4);
  assert.equal(CHALLENGES.length, 15);
  const sizes = CUPS.map((cup) => challengesInCup(cup.id).length);
  assert.deepEqual(sizes, [3, 4, 4, 4]);
  for (const cup of CUPS) {
    assert.equal(challengesInCup(cup.id).every((c) => c.cup === cup.id), true);
  }
  assert.equal(CHALLENGES.length * MEDALS.length, 45, 'every game wears three medals');
});

check('ids are unique and resolvable', () => {
  const ids = new Set();
  for (const c of CHALLENGES) {
    assert.ok(!ids.has(c.id), `duplicate id ${c.id}`);
    ids.add(c.id);
    assert.equal(challengeById(c.id), c);
    assert.equal(challengeById('nope'), null);
    assert.equal(challengeById(null), null);
  }
});

check('every challenge is playable', () => {
  const kinds = new Set(['knock', 'bump', 'score', 'splash', 'ring']);
  for (const c of CHALLENGES) {
    assert.ok(kinds.has(c.kind), `${c.id} kind ${c.kind}`);
    assert.ok(c.name && c.brief && c.hint, `${c.id} has copy`);
    assert.ok(c.time > 0, `${c.id} has a clock`);
    assert.ok(c.launches >= 1, `${c.id} has throws`);
    assert.ok(c.unit, `${c.id} has a unit`);
    assert.ok(['downtown', 'waterpark', 'themepark'].includes(c.level), `${c.id} level`);
    assert.equal(CUPS.some((cup) => cup.id === c.cup), true);
    assert.match(goalText(c), /\d/, `${c.id} goal names a number`);
    // thresholds get harder, in whichever direction the challenge scores
    const { bronze, silver, gold } = c.medals;
    if (c.lowerIsBetter) assert.ok(bronze > silver && silver > gold, `${c.id} ring thresholds`);
    else assert.ok(bronze < silver && silver < gold, `${c.id} thresholds`);
    if (c.kind === 'ring') assert.ok(c.lowerIsBetter, `${c.id} counts down`);
  }
});

check('the ring lives in water and has a radius', () => {
  for (const c of CHALLENGES) {
    if (c.kind !== 'ring') continue;
    const ring = ringSpec(c);
    assert.ok(ring && ring.radius > 0.5, `${c.id} ring`);
    assert.equal(arenaSpecs(c).length, 0, `${c.id} ring has no solid props`);
  }
  assert.equal(ringSpec(CHALLENGES[0]), null);
});

check('layouts produce the props their objective needs', () => {
  const expected = {
    'human-bowling': 10,
    'target-hunt': 8,
    'explosive-frenzy': 11,
    'splash-bullseye': 0,
    cannonball: 0,
    'deck-dash': 6,
    'human-pinball': 6,
    'wave-rider': 0,
    'airborne-assault': 0,
    'demolition-derby': 0,
    'park-rampage': 0,
    'carnival-bowling': 10,
    'ferris-launch': 0,
    'teacup-landing': 0,
    'castle-demolition': 0,
  };
  for (const c of CHALLENGES) {
    const specs = arenaSpecs(c);
    assert.equal(specs.length, expected[c.id], `${c.id} prop count`);
    for (const s of specs) {
      assert.ok(s.id && s.tag && s.type, `${c.id} prop has an id`);
      assert.ok(Number.isFinite(s.pos.x) && Number.isFinite(s.pos.y) && Number.isFinite(s.pos.z));
      assert.ok(s.half && s.pos.y > 0.2, `${c.id} prop sits above the ground`);
    }
  }
  // targets and pins score the same way, but bumpers are solid furniture
  const bumpers = arenaSpecs(challengeById('human-pinball'));
  assert.equal(bumpers.every((b) => b.fixed === true), true);
  const barrels = arenaSpecs(challengeById('explosive-frenzy'));
  assert.equal(barrels.every((b) => b.explosive === true), true);

  // the two marker games have no furniture at all: they are flown and swum
  const wave = challengeById('wave-rider');
  assert.equal(markerSpecs(wave).filter((m) => m.kind === 'buoy').length, 4);
  const air = challengeById('airborne-assault');
  assert.equal(markerSpecs(air).filter((m) => m.kind === 'ring').length, 3);
  assert.equal(markerSpecs(air).filter((m) => m.kind === 'pad').length, 1);
  // the hunt's panels are visibly different from each other
  const hunt = arenaSpecs(challengeById('target-hunt'));
  assert.deepEqual(hunt.map((h) => h.target), ['plain', 'plain', 'plain', 'plain', 'hidden', 'hidden', 'bonus', 'bonus']);
  assert.equal(new Set(hunt.map((h) => h.color)).size, 3, 'three panel colours');
});

check('the next challenge walks the shelf in order', () => {
  assert.equal(nextChallenge(CHALLENGES[0]).id, CHALLENGES[1].id);
  assert.equal(nextChallenge(CHALLENGES[CHALLENGES.length - 1]), null);
  assert.equal(nextChallenge(null), null);
});

/* -------------------------------------------------------------- the medals */

check('medal thresholds, both directions', () => {
  const bowl = challengeById('human-bowling');
  assert.equal(medalFor(bowl, 3), null);
  assert.equal(medalFor(bowl, 20), 'bronze');
  assert.equal(medalFor(bowl, 25), 'bronze');
  assert.equal(medalFor(bowl, 32), 'silver');
  assert.equal(medalFor(bowl, 42), 'gold');
  assert.equal(medalFor(bowl, 50), 'gold');
  assert.equal(medalFor(bowl, null), null);

  const ring = challengeById('splash-bullseye');
  assert.equal(medalFor(ring, 9), null);
  assert.equal(medalFor(ring, 6), 'bronze');
  assert.equal(medalFor(ring, 2), 'silver');
  assert.equal(medalFor(ring, 1.2), 'gold');
});

check('best values keep the better side', () => {
  const bowl = challengeById('human-bowling');
  const ring = challengeById('splash-bullseye');
  assert.equal(bestValue(bowl, 6, 9), 9);
  assert.equal(bestValue(bowl, 9, 6), 9);
  assert.equal(bestValue(bowl, null, 4), 4);
  assert.equal(bestValue(bowl, 4, null), 4);
  assert.equal(bestValue(ring, 4, 2), 2);
  assert.equal(bestValue(ring, 2, 4), 2);
});

check('values read like the challenge', () => {
  const ring = challengeById('splash-bullseye');
  const score = challengeById('demolition-derby');
  assert.equal(formatValue(ring, 3.456), '3.5');
  assert.equal(formatValue(score, 123456), '123,456');
  assert.equal(formatValue(ring, null), '—');
  assert.equal(formatValue(challengeById('human-bowling'), 7), '7');
});

/* ---------------------------------------------------------------- the store */

function fakeWallet() {
  const claims = new Map();
  let balance = 0;
  return {
    balance: () => balance,
    grant(id, amount) {
      if (claims.has(id)) return { ok: false, paid: 0, duplicate: true };
      claims.set(id, amount);
      balance += amount;
      return { ok: true, paid: amount, balance };
    },
    claims: () => claims,
  };
}

function freshStore(now = () => QUIET_DATE) {
  mem.clear();
  const wallet = fakeWallet();
  return { store: createChallengeStore({ wallet, now }), wallet };
}

check('a first run below bronze pays nothing', () => {
  const { store, wallet } = freshStore();
  const res = store.run(challengeById('human-bowling'), 4);
  assert.equal(res.medal, null);
  assert.equal(res.best, 4);
  assert.equal(res.rewards.length, 0);
  assert.equal(store.medal('human-bowling'), null);
  assert.equal(wallet.balance(), 0);
});

check('bronze pays once, and re-earning it pays nothing', () => {
  const { store, wallet } = freshStore();
  const def = challengeById('human-bowling');
  const first = store.run(def, 26);
  assert.equal(first.medal, 'bronze');
  assert.equal(first.improved, true);
  assert.deepEqual(first.rewards.map((r) => r.tier), ['bronze']);
  assert.equal(first.rewards[0].amount, 55);

  const afterFirst = wallet.balance();
  const again = store.run(def, 30);
  assert.equal(again.medal, 'bronze');
  assert.equal(again.rewards.length, 0, 'no second bronze payout');
  assert.equal(wallet.balance(), afterFirst, 'a re-earned medal is worth nothing');
});

check('silver pays the silver tier only, and medals never go backwards', () => {
  const { store, wallet } = freshStore();
  const def = challengeById('human-bowling');
  store.run(def, 26);
  const silver = store.run(def, 41);
  assert.equal(silver.medal, 'silver');
  assert.deepEqual(silver.rewards.map((r) => r.tier), ['silver']);
  assert.equal(silver.rewards[0].amount, 135);
  const before = wallet.balance();
  const bad = store.run(def, 1);
  assert.equal(bad.medal, null);
  assert.equal(store.medal('human-bowling'), 'silver', 'medal is kept');
  assert.equal(store.best('human-bowling'), 41, 'best is kept');
  assert.equal(wallet.balance(), before, 'a worse run pays nothing');
});

check('gold pays the whole ladder once', () => {
  const { store, wallet } = freshStore();
  const res = store.run(challengeById('human-bowling'), 53);
  assert.equal(res.medal, 'gold');
  assert.deepEqual(res.rewards.map((r) => r.tier), ['bronze', 'silver', 'gold']);
  assert.deepEqual(res.rewards.map((r) => r.amount), [55, 135, 290]);
  assert.equal(wallet.balance(), 55 + 135 + 290 + res.unlocks.reduce((n, u) => n + u.amount, 0));
});

check('the ring keeps its lowest distance and pays in order', () => {
  const { store } = freshStore();
  const def = challengeById('splash-bullseye');
  store.run(def, 5);
  assert.equal(store.best(def.id), 5);
  store.run(def, 8);
  assert.equal(store.best(def.id), 5, 'a worse throw does not replace the best');
  store.run(def, 2.1);
  assert.equal(store.best(def.id), 2.1);
  assert.equal(store.medal(def.id), 'silver');
});

check('medals open the cups, three at a time', () => {
  const { store } = freshStore();
  assert.equal(store.unlocked('street'), true, 'the first cup is always open');
  assert.equal(store.unlocked('splash'), false);
  assert.equal(store.unlocked('total'), false);

  store.run(challengeById('human-bowling'), 26);
  store.run(challengeById('target-hunt'), 400);
  assert.equal(store.totalMedals(), 1, 'a hunt run under bronze earns nothing');
  assert.equal(store.unlocked('splash'), false);

  store.run(challengeById('target-hunt'), 900);
  store.run(challengeById('explosive-frenzy'), 2000);
  assert.equal(store.totalMedals(), 3);
  assert.equal(store.cupMedals('street'), 3);
  assert.equal(store.unlocked('splash'), true);
  assert.equal(store.unlocked('total'), false);
});

check('a cleared cup pays its bonus once', () => {
  const { store, wallet } = freshStore();
  const a = store.run(challengeById('human-bowling'), 26);
  const b = store.run(challengeById('target-hunt'), 900);
  assert.equal(a.cupCleared, false);
  assert.equal(b.cupCleared, false);
  const c = store.run(challengeById('explosive-frenzy'), 2000);
  assert.equal(c.cupCleared, true);
  assert.deepEqual(c.rewards.map((r) => r.tier), ['bronze', 'cup']);
  const before = wallet.balance();
  store.run(challengeById('explosive-frenzy'), 5);
  assert.equal(wallet.balance(), before, 'the sweep does not pay twice');
});

check('progress survives a reload of the slot', () => {
  mem.clear();
  const wallet = fakeWallet();
  const first = createChallengeStore({ wallet });
  first.run(challengeById('human-bowling'), 41);
  const second = createChallengeStore({ wallet });
  assert.equal(second.medal('human-bowling'), 'silver');
  assert.equal(second.best('human-bowling'), 41);
  assert.equal(second.totalMedals(), 1);
  assert.ok(mem.has(CHALLENGE_KEY));
});

check('a corrupt record starts clean instead of throwing', () => {
  mem.clear();
  mem.set(CHALLENGE_KEY, '{not json');
  const store = createChallengeStore({ wallet: fakeWallet() });
  assert.equal(store.totalMedals(), 0);
  assert.equal(store.unlocked('street'), true);
});

/* ----------------------------------------------------------- knock counting */

check('a prop counts as knocked when it tips, moves or drops', () => {
  const upright = {
    body: {
      translation: () => ({ x: 0, y: 0.4, z: 0 }),
      rotation: () => ({ x: 0, y: 0, z: 0, w: 1 }),
    },
    home: { pos: { x: 0, y: 0.4, z: 0 } },
    challenge: { tag: 'pin' },
  };
  assert.equal(knockedOut(upright), false);
  const tipped = {
    ...upright,
    body: {
      translation: () => ({ x: 0, y: 0.2, z: 0 }),
      rotation: () => ({ x: 0.7071, y: 0, z: 0, w: 0.7071 }),
    },
  };
  assert.equal(knockedOut(tipped), true);
  const shoved = {
    ...upright,
    body: {
      translation: () => ({ x: 1.4, y: 0.4, z: 0 }),
      rotation: () => ({ x: 0, y: 0, z: 0, w: 1 }),
    },
  };
  assert.equal(knockedOut(shoved), true);
  const barrel = {
    body: upright.body,
    home: upright.home,
    challenge: { tag: 'barrel' },
    armed: true,
  };
  assert.equal(knockedOut(barrel), false);
  assert.equal(knockedOut({ ...barrel, armed: false }), true);
  assert.equal(countKnocked([upright, tipped, shoved]), 2);
});

check('medal amounts are real money', () => {
  for (const m of MEDALS) {
    assert.ok(m.amount > 0 && m.amount === Math.round(m.amount), `${m.id} amount`);
  }
  assert.ok(CUP_BONUS > 0);
  assert.equal(CHALLENGE_BY_ID['human-bowling'].name, 'HUMAN BOWLING');
});

/* ------------------------------------------------- the four hub sections */

check('every game has art, a difficulty and a real level', () => {
  const levels = new Set(['downtown', 'waterpark', 'themepark']);
  const diffs = new Set(['EASY', 'MEDIUM', 'HARD', 'BRUTAL']);
  for (const def of CHALLENGES) {
    const art = GAME_ART[def.id];
    assert.ok(art, `${def.id} has art`);
    assert.ok(art.icon && art.from && art.to, `${def.id} art is complete`);
    assert.ok(diffs.has(art.difficulty), `${def.id} difficulty`);
    assert.ok(levels.has(def.level), `${def.id} level`);
    assert.ok(def.tagline.length > 4, `${def.id} tagline`);
  }
});

check('missions point at real games and reachable goals', () => {
  assert.ok(MISSIONS.length >= 9);
  const ids = new Set();
  for (const m of MISSIONS) {
    assert.ok(!ids.has(m.id), `${m.id} unique`);
    ids.add(m.id);
    const def = challengeById(m.game);
    assert.ok(def, `${m.id} game exists`);
    assert.ok(m.reward > 0, `${m.id} pays`);
    // the goal must be at or inside the game's own best case
    if (m.mode === 'gte') assert.ok(m.target <= Math.max(def.medals.gold, def.goal.target || 0), `${m.id} reachable`);
  }
  assert.equal(missionsForGame('human-bowling').length, 2);
});

check('missionDone respects the direction of the goal', () => {
  assert.equal(missionDone({ mode: 'gte', target: 8 }, 8), true);
  assert.equal(missionDone({ mode: 'gte', target: 8 }, 7.9), false);
  assert.equal(missionDone({ mode: 'lte', target: 1.5 }, 1.2), true);
  assert.equal(missionDone({ mode: 'lte', target: 1.5 }, 1.6), false);
  assert.equal(missionDone({ mode: 'gte', target: 8 }, null), false);
});

check('a mission pays once, the first time its goal is met', () => {
  const { store, wallet } = freshStore();
  const def = challengeById('human-bowling');
  const res = store.run(def, 40);
  const strike = res.unlocks.find((u) => u.kind === 'mission' && u.title === 'STRIKE');
  assert.ok(strike, 'STRIKE unlocked');
  assert.equal(strike.amount, 270);
  assert.ok(store.missionState().find((m) => m.id === 'strike').done);
  const before = wallet.balance();
  const again = store.run(def, 41);
  assert.equal(again.unlocks.filter((u) => u.kind === 'mission').length, 0, 'no second payout');
  assert.equal(wallet.balance(), before);
  assert.equal(store.run(def, 53).unlocks.find((u) => u.kind === 'mission').title, 'FULL HOUSE');
});

check('achievements unlock from the record and pay once', () => {
  const { store, wallet } = freshStore();
  assert.equal(store.awardState().find((a) => a.id === 'first-blood').done, false);
  const res = store.run(challengeById('human-bowling'), 26);
  assert.ok(res.unlocks.some((u) => u.kind === 'award' && u.title === 'FIRST BLOOD'));
  const award = store.awardState().find((a) => a.id === 'first-blood');
  assert.equal(award.done, true);
  assert.equal(award.progress, 1);
  const second = store.run(challengeById('target-hunt'), 900);
  assert.equal(second.unlocks.filter((u) => u.title === 'FIRST BLOOD').length, 0, 'first blood is not paid twice');
  const state = store.awardState();
  assert.equal(state.length, ACHIEVEMENTS.length);
  assert.ok(state.every((a) => a.progress >= 0 && a.progress <= 1));
});

check('the rotation pays its pick, and only on a run that medalled', () => {
  const { store, wallet } = freshStore(() => BOWLING_DAY);
  const def = challengeById('human-bowling');
  const nothing = store.run(def, 2);
  assert.equal(nothing.unlocks.filter((u) => u.kind === 'rotation').length, 0, 'no bonus for a dud run');
  const paid = store.run(def, 26);
  const rotation = paid.unlocks.filter((u) => u.kind === 'rotation');
  assert.equal(rotation.length, 1);
  assert.equal(rotation[0].amount, 225);
  assert.equal(rotation[0].title, 'DAILY PICK');
  const before = wallet.balance();
  const twice = store.run(def, 30);
  assert.equal(twice.unlocks.filter((u) => u.kind === 'rotation').length, 0, 'daily paid once');
  assert.equal(wallet.balance(), before);
});

check('three rotation slots, fixed for the day and ending in the future', () => {
  const now = new Date(2026, 4, 20, 9, 0, 0);
  const a = rotationSlots(now);
  const b = rotationSlots(new Date(2026, 4, 20, 22, 0, 0));
  assert.equal(a.length, 3);
  assert.deepEqual(a.map((s) => s.id), ['daily', 'weekly', 'monthly']);
  assert.deepEqual(a.map((s) => s.game.id), b.map((s) => s.game.id), 'stable through the day');
  assert.deepEqual(a.map((s) => s.claim), b.map((s) => s.claim));
  for (const slot of a) {
    assert.ok(slot.bonus > 0);
    assert.ok(slot.endsAt.getTime() > now.getTime(), `${slot.id} still running`);
    assert.ok(slot.endsAt.getTime() - now.getTime() <= 32 * 86400000, `${slot.id} ends soon`);
  }
  // tomorrow is a different day, so at least the daily claim must roll over
  const next = rotationSlots(new Date(2026, 4, 21, 9, 0, 0));
  assert.notEqual(next[0].claim, a[0].claim);
  assert.equal(weekKey(new Date(2026, 4, 20)), '2026-W21');
  assert.equal(monthKey(new Date(2026, 4, 20)), '2026-05');
});

check('a run counts toward the stats the hub shows', () => {
  const { store } = freshStore();
  assert.equal(store.stats().runs, 0);
  store.run(challengeById('human-bowling'), 26);
  store.run(challengeById('target-hunt'), 3);
  assert.equal(store.stats().runs, 2);
  assert.ok(store.stats().bucks > 0);
  assert.equal(store.golds(), 0);
});


console.log(`\nchallenges: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
