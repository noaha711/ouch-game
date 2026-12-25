// Phase 08 — the flyer audition and unlock card, plain node.
//
// Locks the data and source wiring: 19 distinct playable flyers with one price
// each, shared model / state / performance across Store, Gallery and Choose,
// a live Store preview only while a card is open (one at a time), drag-to-turn,
// tap-to-perform, a single state action, real shortfall with earning routes,
// confirmation details, cancel, purchase guards, and no way for a preview to
// spend, equip or change the equipped flyer.
import { readFileSync } from 'node:fs';
import {
  CHARACTERS, RARITY, RARITY_BANDS, characterById, inPriceBand,
} from '../src/characterCatalog.js';

const menuSrc = readFileSync(new URL('../src/menu.js', import.meta.url), 'utf8');
const cssSrc = readFileSync(new URL('../style.css', import.meta.url), 'utf8');
const catalogSrc = readFileSync(new URL('../src/characterCatalog.js', import.meta.url), 'utf8');
const audioSrc = readFileSync(new URL('../src/audio.js', import.meta.url), 'utf8');

const checks = [];
let failed = 0;
function check(name, ok, detail = '') {
  checks.push({ name, ok });
  if (!ok) failed += 1;
  console.log(`${ok ? '  ok' : 'FAIL'}: ${name}${detail ? ` (${detail})` : ''}`);
}
const section = (src, from, to) => {
  const a = src.indexOf(from);
  const b = src.indexOf(to, a + 1);
  return a >= 0 && b > a ? src.slice(a, b) : '';
};

/* ------------------------------------------------------------ the line-up */

check('twenty-two distinct playable flyer entries', CHARACTERS.length === 22
  && new Set(CHARACTERS.map((c) => c.id)).size === 22
  && CHARACTERS.every((c) => c.name && c.animation && c.cue && c.cue.profile), `count=${CHARACTERS.length}`);

const tiers = [
  ['simone-sparks', 'SIMONE SPARKS', 'rare', 21600],
  ['vesper-hex', 'VESPER HEX', 'epic', 33600],
  ['marisol-vega', 'MARISOL VEGA', 'legendary', 48000],
];
check('the three women keep name, rarity and proposed price', tiers.every(([id, name, rarity, price]) => {
  const c = characterById(id);
  return c && c.name === name && c.rarity === rarity && c.price === price && c.quote && c.tagline;
}));
check('prices sit inside their rarity bands (no rule conflict)', tiers.every(([id]) => {
  const c = characterById(id);
  const band = RARITY_BANDS[c.rarity];
  return inPriceBand(c) && !!RARITY[c.rarity] && !!band && c.price >= band[0] && c.price <= band[1];
}));
check('each of the three flyer prices is stored once, on its own catalog entry', tiers.every(([id]) => {
  const start = catalogSrc.indexOf(`id: '${id}'`);
  const next = catalogSrc.indexOf("id: '", start + 10);
  const entry = catalogSrc.slice(start, next > 0 ? next : catalogSrc.length);
  return start >= 0 && (entry.match(/\bprice:\s*\d+/g) || []).length === 1;
}));
check('the Store, Gallery and Choose read prices from the catalog, never literals', (() => {
  const menu = menuSrc;
  return !/\b(21600|33600|48000)\b/.test(menu)
    && /roster\.buy\(/.test(menu) && /c\.price/.test(menuSrc);
})());
check('benefits stay cosmetic: no gameplay stat or physics branch reads the flyer', (() => {
  const cat = section(catalogSrc, 'RARITY_BANDS', 'const CHARACTERS');
  return !/speed|mass|power|boost|multiplier/i.test(cat);
})());

/* --------------------------------------------------- store card portraits */

const thumb = section(menuSrc, 'function shopThumb(character)', 'function setShopSlotState');
check('shelf portrait is a bold three-quarter bust from the real skinned model', /model\.rotation\.y = 0\.42/.test(thumb)
  && /bustH = height \* 0\.5/.test(thumb)
  && /bustY = centre\.y \+ height \* 0\.27/.test(thumb)
  && /makeModel\(getParts\(\), character\)/.test(thumb)
  && /if \(!model\.userData\.skinned\) throw/.test(thumb));
check('portrait canvas is a sharp 4:5 bust', /canvas\.width = 320/.test(menuSrc) && /canvas\.height = 400/.test(menuSrc));
const card = section(menuSrc, 'function characterShopCard(c)', 'function backdropShopCard(b)');
check('shelf card shows rarity label, short name, one-line quote, green bill beside price', /shop-rarity/.test(card)
  && /c\.name/.test(card) && /shop-card-line/.test(card) && /c\.tagline/.test(card)
  && /<i class="note" aria-hidden="true"><\/i><b>\$\{formatBucks\(price\)\}/.test(card));

/* --------------------------------------------------------- audition card */

const flyerHtml = section(menuSrc, 'id="shop-flyer"', 'id="shop-sheet"');
check('opened flyer card exists in the Store with live canvas and controls', ['shop-flyer-canvas', 'shop-flyer-prev', 'shop-flyer-next',
  'shop-flyer-face', 'shop-flyer-close', 'shop-flyer-rarity', 'shop-flyer-name', 'shop-flyer-quote',
  'shop-flyer-price', 'shop-flyer-state', 'shop-flyer-short', 'shop-flyer-action', 'shop-flyer-replay',
].every((id) => flyerHtml.includes(`id="${id}"`)));
check('opened card keeps the rarity accent, quote and green bill beside the price',
  /shop-flyer-rarity/.test(flyerHtml) && /shop-flyer-quote/.test(flyerHtml)
  && /id="shop-flyer-price"[\s\S]*?<i class="note"[\s\S]*?<b>21,600<\/b>/.test(flyerHtml));
check('tapping a Store flyer card opens the audition card first', (() => {
  const open = section(menuSrc, 'function openShopItem(kind, id)', 'function shopUse(kind, id)');
  return /if \(kind === 'characters'\) \{\s*openShopFlyer\(id\);\s*return;\s*\}/.test(open)
    && /function openShopFlyer\(/.test(menuSrc);
})());
check('audition shares the real model, state, selected flyer and performance', (() => {
  const show = section(menuSrc, 'function showShopFlyer(id)', 'function stepShopFlyer');
  const perf = section(menuSrc, 'function ensurePerformance(model)', 'function performanceActing');
  return /makeModel\(getParts\(\), character\)/.test(show)
    && /flyerSelectionFor|ensurePerformance\(model\)/.test(menuSrc)
    && /hasPerformance/.test(perf)
    && /roster\.owns\(c\.id\)/.test(section(menuSrc, 'function syncShopFlyer()', 'function showShopFlyer'))
    && /roster\.selected\(\)\.id === c\.id/.test(section(menuSrc, 'function syncShopFlyer()', 'function showShopFlyer'));
})());
check('full-body preview runs only while the card is open, front-facing by default',
  /function startShopFlyerLoop\(\) \{[\s\S]*?if \(!view \|\| view === false \|\| !view\.model \|\| state\.current !== 'store' \|\| !shopFlyerId[\s\S]*?shopFlyerConfirm/.test(menuSrc)
  && /function showShopFlyer\(id\)[\s\S]*?setShopFlyerSpin\(0\)/.test(menuSrc)
  && /model\.rotation\.set\(0, 0, 0\)/.test(section(menuSrc, 'function showShopFlyer(id)', 'function stepShopFlyer'))
  && /Manual rotation only: no auto-spin, no inertia and no drift/.test(menuSrc)
  && !/shopFlyerSpin\s*\*=/.test(menuSrc.replace(/shopFlyerSpin = value/g, ''))
  && !/shopFlyerSpin\s*\+=/.test(menuSrc));
check('one live 3D preview at a time: closing, confirming or leaving pauses it', (() => {
  const close = section(menuSrc, 'function closeShopFlyer({', 'function shopFlyerAction()');
  const action = section(menuSrc, 'function shopFlyerAction()', 'function bindShopFlyerInput()');
  const showFn = section(menuSrc, 'function show(name)', 'function createTitleReel(host)');
  const vis = section(menuSrc, 'function bindShopFlyerInput()', '/* The store\'s flyer artwork');
  return /stopShopFlyerLoop\(\);/.test(close) && /view\.model = null/.test(close)
    && /sheet\.classList\.add\('hidden'\)/.test(close)
    && /shopFlyerConfirm = true[\s\S]*?stopShopFlyerLoop\(\)/.test(action)
    && /if \(name !== 'store'\) \{\s*closeShopFlyer\(\{ focus: false \}\);/.test(showFn)
    && /document\.hidden[\s\S]*?stopShopFlyerLoop\(\)/.test(vis);
})());
check('Gallery and Choose viewers only run on their own screens, so Store is the only other preview',
  /active: \(\) => state\.current === 'gallery'/.test(menuSrc)
  && /active: \(\) => state\.current === 'characters'/.test(menuSrc)
  && /function startShopFlyerLoop\(\)[\s\S]*?state\.current !== 'store'/.test(menuSrc));
check('arrows change the flyer (buttons + keyboard), reset to front and stay locked-preview-safe', (() => {
  const step = section(menuSrc, 'function stepShopFlyer(delta)', 'function playShopFlyerTap');
  return /showShopFlyer\(next\.id\);\s*syncShopFlyer\(\);/.test(step)
    && /#shop-flyer-prev'\)[\s\S]{0,60}stepShopFlyer\(-1\)/.test(menuSrc)
    && /#shop-flyer-next'\)[\s\S]{0,60}stepShopFlyer\(1\)/.test(menuSrc)
    && /e\.key === 'ArrowRight'[\s\S]{0,60}stepShopFlyer\(1\)/.test(menuSrc)
    && /setShopFlyerSpin\(0\)/.test(section(menuSrc, "closest('#shop-flyer-face')", "closest('#shop-flyer-replay')"));
})());
check('manual drag to turn: one active pointer, fixed radians per px, no clamp, no inertia', (() => {
  const bind = section(menuSrc, 'function bindShopFlyerInput()', '/* The store\'s flyer artwork');
  const tol = menuSrc.match(/const SHOP_FLYER_DRAG_PX = (\d+(?:\.\d+)?);/);
  return !!tol && Number(tol[1]) >= 8 && Number(tol[1]) <= 12
    && /const SHOP_FLYER_RAD_PER_PX = 0\.012;/.test(menuSrc)
    && /if \(shopFlyerPress\) return;/.test(bind)
    && /e\.pointerId !== shopFlyerPress\.id/.test(bind)
    && /p\.intent = 'rotate'/.test(bind)
    && /shopFlyerSpin \+ dx \* SHOP_FLYER_RAD_PER_PX/.test(bind)
    && !/Math\.(min|max)\(\s*shopFlyerSpin/.test(bind)
    && !/velocity|inertia|\*=\s*0\.9/i.test(bind.replace(/\/\/[^\n]*/g, ''));
})());
check('one deliberate tap plays her act and voice; a swipe never buys or taps', (() => {
  const tap = section(menuSrc, 'function playShopFlyerTap(', 'function resumeShopFlyerCard');
  const bind = section(menuSrc, 'function bindShopFlyerInput()', '/* The store\'s flyer artwork');
  return /perf\.replay\(source\) : perf\.play\(source\)/.test(tap)
    && /playFlyerCue\(c, source\)/.test(tap)
    && /if \(dist > SHOP_FLYER_DRAG_PX\)/.test(bind)
    && /if \(p\.intent === 'rotate'\)[\s\S]*?return;/.test(bind)
    && /playShopFlyerTap\('shop-tap'\);/.test(bind)
    && !/roster\.buy|wallet\.buy|roster\.select|openShopConfirm|openShopItem/.test(bind + tap);
})());
check('sound and motion settings are respected', /perf\.update\(dt, \{ reducedMotion: stillMotion\(\), paused: document\.hidden \}\)/.test(menuSrc)
  && /if \(audio\.state\(\)\.muted\) return false;\s*return audio\.performanceCue/.test(readFileSync(new URL('../src/main.js', import.meta.url), 'utf8'))
  && /function playFlyerCue[\s\S]*?onCharacterCue/.test(menuSrc)
  && /if \(stillMotion\(\)\) return;/.test(menuSrc));

/* ------------------------------------------------- preview never purchases */

check('preview code cannot spend, equip or change the equipped flyer', (() => {
  const preview = [
    section(menuSrc, 'function showShopFlyer(id)', 'function stepShopFlyer'),
    section(menuSrc, 'function stepShopFlyer(delta)', 'function playShopFlyerTap'),
    section(menuSrc, 'function playShopFlyerTap(', 'function resumeShopFlyerCard'),
    section(menuSrc, 'function bindShopFlyerInput()', '/* The store\'s flyer artwork'),
    section(menuSrc, 'function syncShopFlyer()', 'function showShopFlyer'),
    section(menuSrc, 'function openShopFlyer(', 'function closeShopFlyer('),
  ].join('\n');
  return !/roster\.buy|wallet\.buy|roster\.select\(|backdrops\.buy|levelAccess\.buy|confirmShopPurchase|shopUse\(/.test(preview);
})());

/* ------------------------------------------------------- one clear action */

const sync = section(menuSrc, 'function syncShopFlyer()', 'function showShopFlyer');
check('one state action: Unlock for price / Need shortfall more / Equip / Equipped',
  /action\.textContent = 'EQUIPPED'/.test(sync)
  && /action\.textContent = 'EQUIP'/.test(sync)
  && /action\.textContent = `NEED \$\{formatBucks\(short\)\} MORE`/.test(sync)
  && /action\.textContent = `UNLOCK FOR \$\{formatBucks\(price\)\} OUCH BUCKS`/.test(sync)
  && /action\.disabled = true/.test(sync));
check('short balance shows the real shortfall and a clear way to earn', (() => {
  const action = section(menuSrc, 'function shopFlyerAction()', 'function bindShopFlyerInput()');
  const sheetHtml = section(menuSrc, 'id="shop-sheet"', 'id="shop-toast"');
  const earn = section(menuSrc, "closest('#shop-sheet-earn')", "closest('#shop-flyer-close')");
  return /You have \$\{formatBucks\(balance\)\} Ouch Bucks — need \$\{formatBucks\(short\)\} more\./.test(sync)
    && /Need \$\{formatBucks\(plan\.missing\)\} more Ouch Bucks/.test(menuSrc)
    && /id="shop-sheet-bucks"[\s\S]*?GET OUCH BUCKS/.test(sheetHtml)
    && /id="shop-sheet-earn"[\s\S]*?EARN IN CHALLENGES/.test(sheetHtml)
    && /show\('quests'\)/.test(earn)
    && /shopFlyerAction[\s\S]*?syncShopSheet\(\)/.test(action);
})());

/* ------------------------------------------------------ confirmation card */

const sheetHtml = section(menuSrc, 'id="shop-sheet"', 'id="shop-toast"');
check('confirmation shows name, total cost, balance, remaining balance and cancel', /id="shop-sheet-title"/.test(sheetHtml)
  && /TOTAL COST/.test(sheetHtml) && /id="shop-sheet-price"/.test(sheetHtml)
  && /YOUR BALANCE/.test(sheetHtml) && /id="shop-sheet-balance"/.test(sheetHtml)
  && /id="shop-sheet-after"/.test(sheetHtml) && /id="shop-sheet-short"/.test(sheetHtml)
  && /id="shop-sheet-cancel"[\s\S]*?CANCEL/.test(sheetHtml)
  && /id="shop-sheet-confirm"/.test(sheetHtml));
check('confirmation returns to the same card on cancel, shortfall and success', (() => {
  const close = section(menuSrc, 'function closeShopSheet(', 'function openShopItem(');
  const confirm = section(menuSrc, 'function confirmShopPurchase()', '/* ------------------------------------------- store flyer card');
  const resume = section(menuSrc, 'function resumeShopFlyerCard(', 'function openShopFlyer(');
  return /const backToCard = state\.current === 'store' && shopFlyerConfirm && !!shopFlyerId;/.test(close)
    && /if \(backToCard\) \{\s*resumeShopFlyerCard\(focus\);\s*return;\s*\}/.test(close)
    && /res\.ok[\s\S]*?closeShopSheet\(\{ focus: false \}\);[\s\S]*?refreshAfterEntitlementChange/.test(confirm)
    && /sheet\.classList\.remove\('hidden'\)/.test(resume)
    && /openModalLock\(sheet, \(\) => \{ if \(shopFlyerConfirm\) return; closeShopFlyer\(\); \}\)/.test(resume);
})());
check('purchase guards: busy flag, token, fresh recheck of item, ownership, price, balance, save result',
  /function confirmShopPurchase\(\)[\s\S]*?if \(!pending \|\| shopUI\.busy\) return;/.test(menuSrc)
  && /state\.current !== 'store' \|\| document\.hidden/.test(section(menuSrc, 'function confirmShopPurchase()', '/* ------------------------------------------- store flyer card'))
  && /sheet\.dataset\.pending !== pending\.id \|\| sheet\.dataset\.pendingKind !== pending\.kind/.test(menuSrc)
  && /if \(shopOwns\(pending\.kind, pending\.id\)\)/.test(menuSrc)
  && /if \(item\.price !== shopUI\.pendingPrice\)/.test(menuSrc)
  && /if \(balance < item\.price\)/.test(menuSrc)
  && /catch \(e\) \{\s*res = \{ ok: false, reason: 'failed' \};/.test(menuSrc)
  && /res\.reason === 'unsaved'/.test(menuSrc)
  && /if \(token !== shopUI\.token\) return;/.test(menuSrc));
check('equip action guards double taps and a failed save', (() => {
  const action = section(menuSrc, 'function shopFlyerAction()', 'function bindShopFlyerInput()');
  return /if \(state\.current !== 'store' \|\| !shopFlyerId \|\| shopFlyerConfirm \|\| shopUI\.busy\) return;/.test(action)
    && /const res = roster\.select\(c\.id\);/.test(action)
    && /COULD NOT SAVE — TRY AGAIN/.test(action);
})());

/* ---------------------------------------------------- counts and legacy */

check('counts read the live 22-entry roster, no stale 16 placeholder', /paintShopCounts[\s\S]*?CHARACTERS\.length/.test(menuSrc)
  && /\$\{galleryIndex \+ 1\} \/ \$\{CHARACTERS\.length\}/.test(menuSrc)
  && !/\/ 16</.test(menuSrc)
  && /id="shop-count-characters">0 \/ 22</.test(menuSrc)
  && /id="gallery-count">1 \/ 22</.test(menuSrc));
check('the Store audition loop is registered and marked off when it stops', /gfxMarkLoop\('store-flyer', \(\) => shopFlyerLoopRunning && state\.current === 'store'/.test(menuSrc)
  && /function stopShopFlyerLoop\(\)[\s\S]*?gfxMarkLoop\('store-flyer', false\);/.test(menuSrc));
check('Gallery opens on the selected flyer, shared with Store and Choose', (() => {
  const start = section(menuSrc, 'function startGallery()', 'function stopGallery()');
  return /if \(!ret\) \{\s*const equippedAt = CHARACTERS\.findIndex\(\(c\) => c\.id === roster\.selected\(\)\.id\);\s*if \(equippedAt >= 0\) galleryIndex = equippedAt;/.test(start);
})());
check('no flyer-roster trophy or legacy rule assumes 16', (() => {
  const challenges = readFileSync(new URL('../src/challenges.js', import.meta.url), 'utf8');
  return !/CHARACTERS\.length\s*===?\s*16/.test(menuSrc + challenges + catalogSrc)
    && !/char:.*16|all.*16.*flyer|16.*flyer.*troph/i.test(challenges)
    && !/own\s+all/i.test(challenges);
})());

/* ---------------------------------------------------------------- styling */

check('neon card styling covers the audition stage, controls and states', ['.shop-flyer-card', '.shop-flyer-stage',
  '.shop-flyer-arrow', '.shop-flyer-face', '.shop-flyer-action', '.shop-flyer-rarity',
  '.shop-flyer-short', '.shop-sheet-earn', '.shop-flyer-fallback.hidden',
].every((sel) => cssSrc.includes(sel)) && /\.shop-flyer-stage \{[\s\S]*?touch-action: none;/.test(cssSrc));

/* ------------------------------------------------------------ diagnostics */

check('dev diagnostics expose the audition state for browser proof', /shopFlyerDebug\(\) \{[\s\S]*?actionLabel/.test(menuSrc)
  && /otherLoops: \{ gallery: galleryLoopRunning, roster: rosterLoopRunning \}/.test(menuSrc));

void audioSrc;
void RARITY;
console.log(`\nPhase 08 flyer audition: ${checks.length - failed}/${checks.length} checks passed`);
if (failed) process.exit(1);
