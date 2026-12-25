// Tips are a first-play-through thing: each one shows for a few seconds, then it
// never comes back. The full control list lives under HOW TO PLAY, so there is no
// on/off switch to test any more.
const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
};

const { createHints } = await import('../src/hints.js');

let failures = 0;
const fail = (m) => { failures += 1; console.log('  FAIL:', m); };
const ok = (cond, m) => { if (!cond) fail(m); };

// --- one shot --------------------------------------------------------------------
{
  const hints = createHints({ duration: 4000 });
  const t0 = 1000;
  ok(hints.offer('block1', 'PULL BACK', t0) === 'PULL BACK', 'the first request should show the tip');
  ok(hints.offer('block1', 'PULL BACK', t0 + 1000) === 'PULL BACK', 'the tip should stay up while it is on screen');
  ok(hints.offer('block1', 'PULL BACK', t0 + 4100) === '', 'the tip should go away when its time is up');
  ok(hints.offer('block1', 'PULL BACK', t0 + 60000) === '', 'a tip must never come back after its run');
  console.log('one shot: shows once, holds, then stays gone');
}

// --- one at a time and separate ids ---------------------------------------------
{
  const hints = createHints({ duration: 4000 });
  ok(hints.offer('block2a', 'FLING', 0) === 'FLING', 'the first tip of a session should show');
  ok(hints.offer('block2b', 'STEER', 500) === '', 'a second tip must wait for the first');
  ok(hints.offer('block2b', 'STEER', 5000) === 'STEER', 'the second tip shows once the first is done');
  ok(hints.offer('block2a', 'FLING', 6000) === '', 'the first tip is used up');
  console.log('one at a time: tips queue behind each other and each keeps its own flag');
}

// --- survives a reload ------------------------------------------------------------
{
  const hints = createHints({ duration: 4000 });
  ok(hints.offer('block3', 'LUNGE', 0) === 'LUNGE', 'the lunge tip shows on the first play');
  const next = createHints({ duration: 4000 }); // a later session
  ok(next.offer('block3', 'LUNGE', 0) === '', 'a used tip stays used on the next launch');
  ok(next.offer('block4', 'STEER', 0) === 'STEER', 'an unseen tip still shows on a later launch');
  console.log('persisted: a tip seen once is gone in later sessions, new tips still appear');
}

// --- a broken store must not break the game --------------------------------------
{
  store.set('ouch.hints.seen', 'not json at all');
  const hints = createHints({ duration: 4000 });
  ok(hints.offer('block5', 'FLING', 0) === 'FLING', 'a corrupt store should just start the tips over');
  store.delete('ouch.hints.seen');
  console.log('robust: a corrupt saved state falls back to showing the tips again');
}

if (failures === 0) console.log('OK: hints show once, hold briefly, then stay gone');
else { console.log(`${failures} failure(s)`); process.exitCode = 1; }
