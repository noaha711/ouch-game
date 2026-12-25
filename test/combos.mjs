// Named combos are per level, and the first level's recipes are pinned here so
// they cannot drift. A level added later with no combos of its own fails here
// rather than going out with nothing to chase.

let failures = 0;
const fail = (m) => { failures += 1; console.log('  FAIL:', m); };
const ok = (cond, m) => { if (!cond) fail(m); };

const { LEVELS } = await import('../src/menu.js');
const { CONFIG } = await import('../src/config.js');
const { LEVEL_COMBOS, combosFor, levelsMissingCombos } = await import('../src/combos.js');

// --- the street keeps exactly the recipes it had ----------------------------------
{
  const ids = combosFor('downtown').map((c) => `${c.id}:${c.name}:${c.bonus}`);
  ok(ids.join('|') === 'binjuice:BIN JUICE:5000|signspinner:SIGN SPINNER:7500|pierpressure:PIER PRESSURE:12000|glasshouse:GLASS HOUSE:9000|shardstorm:SHARD STORM:11000',
    'downtown still pays BIN JUICE, SIGN SPINNER and PIER PRESSURE for the same money, plus the two glass recipes');
  const glass = combosFor('downtown').filter((c) => c.types.includes('window'));
  ok(glass.length >= 2, 'the street pays for going through its windows');
}

// --- every level on the picker has its own -----------------------------------------
ok(LEVELS.length >= 2, 'the picker still lists the levels');
ok(levelsMissingCombos().length === 0, 'every level on the picker has combos of its own');
ok(levelsMissingCombos([{ id: 'cityroof' }]).join() === 'cityroof', 'a new level with no combos is reported');
ok(combosFor('cityroof').length === 0, 'an unknown level gets no recipes, never the street ones');

// --- the water park's recipes are made of moves it can actually make --------------
{
  const park = combosFor('waterpark');
  ok(park.length >= 4, 'the water park has a set of recipes, not just one');
  const has = (type) => park.some((c) => c.types.includes(type));
  ok(has('water'), 'pool water is one of the kinds the park pays for');
  ok(has('slide'), 'flumes are one of the kinds the park pays for');

  // the moves main.js scores itself, plus the props the park is furnished with
  const reachable = new Set(['water', 'slide', 'vent', 'bowl', 'pad', 'bucket',
    'npc', 'ball', 'tube', 'raft', 'lilo', 'floatToy', 'lounger', 'parasol', 'cooler',
    'buoy', 'crate', 'barrel', 'boom', 'sign', 'canopy']);
  for (const combo of park) {
    for (const type of combo.types) {
      ok(reachable.has(type), `${combo.name} asks for "${type}", which the park can produce`);
    }
  }
}

// --- and the tables themselves are sound across every level ------------------------
{
  const seen = new Set();
  for (const [levelId, combos] of Object.entries(LEVEL_COMBOS)) {
    ok(combos.length > 0, `${levelId} has combos`);
    for (const combo of combos) {
      ok(!seen.has(combo.id), `${combo.id} is only defined once across the game`);
      seen.add(combo.id);
      ok(typeof combo.name === 'string' && combo.name.length > 0, `${combo.id} has a name to shout`);
      ok(combo.name === combo.name.toUpperCase(), `${combo.id} is written in shouting caps`);
      ok(Number.isFinite(combo.bonus) && combo.bonus > 0, `${combo.id} pays something`);
      ok(Array.isArray(combo.types) && combo.types.length >= 2, `${combo.id} asks for at least two kinds`);
      ok(new Set(combo.types).size === combo.types.length, `${combo.id} does not ask for the same kind twice`);
    }
  }
}

// --- and the old copy in the config is gone, so there is one source of truth ------
ok(!Array.isArray(CONFIG.score.combos), 'the config no longer carries a second copy of the recipes');

console.log(`combos: ${Object.keys(LEVEL_COMBOS).length} levels, ${Object.values(LEVEL_COMBOS).flat().length} recipes`);

if (failures) {
  console.log(`FAILED: ${failures} combo check(s)`);
  process.exit(1);
}
console.log('OK: every level pays for its own moves, and the street keeps its recipes');
