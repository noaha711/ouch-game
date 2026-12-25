// Fractures: every body part maps to a bone, harder hits break harder, a second
// break on the same bone makes it worse, and the hospital bill adds up.
const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
};

const { createInjuries, BONES, SEVERITY } = await import('../src/injuries.js');
const { CONFIG } = await import('../src/config.js');

let failures = 0;
const fail = (m) => { failures += 1; console.log('  FAIL:', m); };
const ok = (cond, m) => { if (!cond) fail(m); };

/* every ragdoll part has a bone, and every bone id is unique */
{
  const ids = new Set();
  for (const [part, bone] of Object.entries(BONES)) {
    ok(!!bone.bone && !!bone.label, `${part} needs a bone and a label`);
    ok(!ids.has(bone.bone), `${bone.bone} is used twice`);
    ids.add(bone.bone);
  }
  ok(ids.size === 11, `expected 11 bones, got ${ids.size}`);
  console.log(`bones: ${ids.size} parts mapped (${[...ids].join(', ')})`);
}

/* a light knock breaks nothing; a solid hit does */
{
  const inj = createInjuries();
  ok(inj.hit('head', 'light') === null, 'a light knock should not break bone');
  ok(inj.count() === 0, 'nothing to report after a graze');
  ok(inj.total() === 0, 'a graze costs nothing');
  ok(inj.list().length === 0, 'the X-ray is clean');

  ok(inj.hit('head', 'medium') === 'skull', 'a medium hit cracks the skull');
  ok(inj.count() === 1, 'one bone reported');
  const row = inj.list()[0];
  ok(row.label === 'SKULL' && row.severity === 'CRACK', `the skull reads as a crack, got ${row.severity}`);
  ok(row.cost === Math.round(SEVERITY[1].cost * BONES.head.factor), 'the skull costs more than a plain bone');
  console.log(`one crack: SKULL CRACK $${row.cost}`);
}

/* the same bone twice gets worse, and the bill climbs */
{
  const inj = createInjuries();
  inj.hit('shinL', 'medium');
  const first = inj.total();
  inj.hit('shinL', 'medium');
  const second = inj.total();
  const afterTwo = inj.list()[0];
  ok(afterTwo.severity === 'FRACTURE', `two cracks on one bone should fracture it, got ${afterTwo.severity}`);
  ok(second > first, 'breaking the same bone again costs more');
  ok(inj.count() === 1, 'it is still one bone, not two');
  inj.hit('shinL', 'medium');
  const afterThree = inj.list()[0];
  const third = inj.total();
  ok(afterThree.severity === 'SHATTERED', `a third break should shatter it, got ${afterThree.severity}`);
  ok(third > second, 'and cost even more');
  console.log(`same bone three times: $${first} → $${second} → $${third} (CRACK → FRACTURE → SHATTERED)`);
}

/* a whole wreck: many bones, worst first, one ambulance */
{
  const inj = createInjuries();
  for (const part of ['head', 'torso', 'pelvis', 'armUL', 'armLL', 'thighR', 'shinR']) {
    inj.hit(part, 'heavy');
  }
  const list = inj.list();
  ok(list.length === 7, `expected 7 broken bones, got ${list.length}`);
  ok(list.every((r) => r.severity === 'FRACTURE'), 'a heavy hit fractures');
  ok(list[0].rank >= list[list.length - 1].rank, 'worst injuries come first');
  const sum = list.reduce((a, r) => a + r.cost, 0);
  ok(inj.total() === sum + 850, 'the bill is the fractures plus the ride to hospital');
  ok(inj.total() > 20000, `a full wreck should be expensive, got $${inj.total()}`);
  console.log(`full wreck: seven bones, $${inj.total()} (fractures $${sum} + ambulance)`);
}

/* escalation is capped, and a reset wipes the slate */
{
  const inj = createInjuries();
  for (let i = 0; i < 8; i += 1) inj.hit('torso', 'extreme');
  ok(inj.list()[0].rank === 3, 'damage never escalates past shattered');
  ok(inj.total() < 60000, 'the bill stays believable');
  inj.reset();
  ok(inj.count() === 0 && inj.total() === 0 && inj.list().length === 0, 'a new launch starts with clean bones');
  console.log('caps and reset: damage stops at shattered, reset clears the X-ray');
}

/* every tier the impact system can produce is understood */
{
  const inj = createInjuries();
  for (const tier of ['light', 'medium', 'heavy', 'extreme']) inj.hit('pelvis', tier);
  ok(inj.count() === 1, 'all four impact tiers map onto one bone');
  ok(CONFIG.ouch.max === 4, 'the Ouch meter is still four points');
}

if (failures === 0) console.log('OK: bones break, escalate, cost money and clear on reset');
else { console.log(`${failures} failure(s)`); process.exitCode = 1; }
