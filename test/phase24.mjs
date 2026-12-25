// Phase 24 — centre the OUCH STORE title, restore the wallet plus everywhere,
// replace the rainbow title plate with one dark base and a feathered glow, and
// focus the GET OUCH BUCKS page on one amount, one state/price and one action.
import { readFileSync } from 'node:fs';
import {
  STORE_BUNDLES, bundleById, bundleTotal, storeBundles,
} from '../src/store.js';

let failures = 0;
let checks = 0;
const ok = (cond, msg) => {
  checks += 1;
  if (!cond) {
    failures += 1;
    console.log('  FAIL:', msg);
  } else {
    console.log('  ok:', msg);
  }
};
const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const menu = read('src/menu.js');
const css = read('style.css');

const section = (src, start, end) => {
  const a = src.indexOf(start);
  if (a < 0) return '';
  const b = src.indexOf(end, a + start.length);
  return b < 0 ? src.slice(a) : src.slice(a, b);
};

/* ---------------------------------------------------------- title and header */
const shopSection = section(menu, '<section class="screen store shop"', '<section class="screen store bucks"');
const bucksSection = section(menu, '<section class="screen store bucks"', '<section class="screen" data-screen="stats">');
const titleSection = section(menu, '<section class="screen title"', '<section class="screen characters"');

ok(shopSection.includes('class="screen-head shop-head"'), 'the Store keeps its dedicated header');
ok(shopSection.indexOf('screen-head-top') < shopSection.indexOf('shop-sign'), 'Store controls sit before the title sign in the header');
ok(/shop-head[\s\S]*screen-back[\s\S]*SPEND[\s\S]*id="shop-wallet"[\s\S]*data-store[\s\S]*shop-sign[\s\S]*OUCH STORE/.test(shopSection),
  'Store has a Back / SPEND / wallet row followed by its own OUCH STORE title row');
ok(shopSection.includes('id="shop-wallet"') && shopSection.includes('class="wallet-plus"'), 'the Store wallet keeps its plus');
ok(titleSection.includes('id="title-wallet"') && titleSection.includes('data-store') && titleSection.includes('class="wallet-plus"'), 'the main title wallet stays linked to Get Ouch Bucks and keeps .wallet-plus');

/* --------------------------------------------------------- currency page DOM */
ok(bucksSection.includes('id="store-wallet"') && /<button class="wallet-chip compact" id="store-wallet"[^>]*data-store/.test(bucksSection),
  'the currency wallet is one button linked directly to Get Ouch Bucks');
ok(/id="store-wallet"[\s\S]*class="wallet-plus"/.test(bucksSection), 'the currency wallet contains .wallet-plus');
ok(!bucksSection.includes('store-sub'), 'the currency header drops its redundant marketing line');
ok(!bucksSection.includes('bundle-flag'), 'the currency page has no marketing flag markup');
ok(bucksSection.includes('GET OUCH BUCKS'), 'the currency title is preserved');
ok(bucksSection.includes('id="store-wallet"') && bucksSection.includes('data-store-back'), 'Back and the wallet stay separate controls');

/* -------------------------------------------------------- bundle rendering */
const renderFn = section(menu, 'function renderBundles()', 'async function openStore()');
ok(renderFn.length > 0, 'renderBundles exists');
ok(renderFn.includes('bundleTotal(b)') && renderFn.includes('formatBucks(total)'), 'each pack still shows its exact total amount');
ok(renderFn.includes('noteFan(total') && renderFn.includes('NOTES_PER_ART'), 'each pack keeps its real green banknote artwork');
ok(renderFn.includes('storeBundles()') && renderFn.includes('data-bundle="${b.id}"'), 'packs still come from the store catalog in order');
ok(renderFn.includes('priceOf(b)') && renderFn.includes('purchases.available()'), 'pricing and StoreKit availability stay wired');
ok(renderFn.includes('disabled') && renderFn.includes('iOS ONLY'), 'real purchases stay disabled with the existing preview state');
ok(renderFn.includes('bundle-buy') && renderFn.includes('data-buy="${b.id}"') && renderFn.includes('UNAVAILABLE'), 'each pack has one action button and an unavailable state');
for (const gone of ['bundle-tag', 'bundle-bonus', 'bundle-pct', 'bundle-chips', 'bundle-chip', 'bundle-tier', 'MOST POPULAR', 'BEST VALUE', '× VALUE', 'OF A LEVEL']) {
  ok(!renderFn.includes(gone), `redundant marketing copy is removed: ${gone}`);
}
ok(renderFn.includes('<b>${formatBucks(total)}</b>') && !renderFn.includes('base') && !renderFn.includes('bonus'), 'only one amount is rendered around each bill, with no repeated base/bonus total');
ok(menu.includes('function openSheet(id)') && menu.includes('TOTAL: ${priceOf(b)}') && menu.includes('function confirmBuy()'), 'the purchase confirmation and safeguards are preserved');
ok(menu.includes('PAY ${priceOf(b)}'), 'the live price still comes from the App Store price label');

/* -------------------------------------------------------- wallet target CSS */
ok(css.includes('.wallet-chip::after') && css.includes('width: max(100%, 48px)'), 'the whole wallet gets a 48px tap target');
ok(css.includes('.wallet-chip.compact {\n  min-height: 44px;'), 'compact header wallets have a real 44px target');
ok(css.includes('.wallet-chip .wallet-plus,\n.screen[data-screen="title"] .title-wallet .wallet-plus,\n#ui .wallet-plus {\n  display: inline-grid !important;'),
  'the plus is restored inside the existing wallet across responsive layouts');
ok(css.includes('.screen[data-screen="title"] .title-wallet {\n  position: absolute;'), 'the title wallet stays in its top corner');
ok(css.includes('.screen.store .shop-head > .screen-head-top') && css.includes('width: 100%'), 'the store controls own a full-width row');

/* --------------------------------------------------------- title/glow CSS */
ok(css.includes('PHASE 24 · STORE & WALLET'), 'the Phase 24 visual block is last in the stylesheet');
const phase24 = css.slice(css.indexOf('PHASE 24 · STORE & WALLET'));
ok(phase24.includes('background-color: #070a11'), 'the store uses one dark base');
ok(phase24.includes('scrollbar-width: none') && phase24.includes('.screen.store::-webkit-scrollbar { width: 0; height: 0; }'),
  'the store has no scrollbar gutter shifting its title centre');
ok(phase24.includes('.screen.store::before') && phase24.includes('filter: blur(30px)') && phase24.includes('mask-image: radial-gradient'),
  'a broad feathered multicolour glow sits behind the title');
ok(phase24.includes('.screen.store .shop-head,\n.screen.store .store-head {\n  display: flex;\n  flex-direction: column;'), 'the store header stacks its control row and title row');
ok(phase24.includes('.screen.store .shop-head > .screen-head-top') && phase24.includes('min-height: 44px;'), 'the control row is full width with a thumb-sized height');
ok(phase24.includes('.screen.store .shop-sign,\n.screen.store .store-sign {\n  display: flex;\n  align-items: center;\n  justify-content: center;\n  width: 100%;'),
  'the title sign is centred in its own full-width row');
ok(phase24.includes('border: 0;') && phase24.includes('background: none;') && phase24.includes('box-shadow: none;'),
  'the old rectangular title plate is removed');
ok(phase24.includes('.screen.store .shop-sign::before,') && phase24.includes('content: none;'), 'the hard rainbow boundary pseudo-element is removed');
ok(phase24.includes('.screen.store .screen-head::after') && phase24.includes('content: none;'), 'the header shelf cut-off rule is removed');
ok(phase24.includes('padding: 0 calc(26px + env(safe-area-inset-right, 0px)) 10px calc(26px + env(safe-area-inset-left, 0px))'),
  'header padding respects safe-area insets');
ok(phase24.includes('.screen.store .shop-tabs') && phase24.includes('#070a1100 100%'), 'the feeder fades through the header into the tabs and grid');
ok(phase24.includes('@media (max-width: 430px)') && phase24.includes('padding-left: calc(16px + env(safe-area-inset-left, 0px))'),
  'narrow screens use a dedicated full-width control row with safe-area padding');
ok(phase24.includes('.screen.store.bucks .bundle-art') && phase24.includes('86px'), 'the currency cards keep the banknote tile');
ok(!phase24.includes('display: none !important') || !/wallet-plus[^}]*display:\s*none/.test(phase24), 'the Phase 24 block never hides the plus');

/* ----------------------------------------------- cached portrait while loading */
const thumbFn = section(menu, 'function shopThumb(character)', 'function setShopSlotState');
ok(thumbFn.indexOf('shopThumbs.has(key)') >= 0 && thumbFn.indexOf('shopThumbs.has(key)') < thumbFn.indexOf('!isSkinnedHeroReady'),
  'a real cached thumbnail is returned before the skinned model is ready');
ok(thumbFn.includes('!model.userData.skinned'), 'only real skinned portraits are cached');
const drawFn = section(menu, 'function drawThumb(slot)', 'let shopLive = null');
ok(drawFn.includes('const cached = shopThumb(c);') && drawFn.includes('put(cached, true);') && drawFn.indexOf('put(cached, true);') < drawFn.indexOf('setShopSlotState(slot, failed'),
  'drawThumb paints a real cached thumbnail while its portrait loads instead of a blank plate');
ok(drawFn.includes("img.dataset.cached = 'true'") && drawFn.includes('requestShopArt(c);'), 'the cached picture is shown while the model load runs');
ok(!/isSkinnedHeroReady\(c\.id\) \? shopThumb/.test(section(menu, 'function paintRosterSheetArt(c)', 'function syncRosterSheet()')),
  'the Play confirmation sheet also uses a cached portrait while the model reloads');
ok(section(menu, 'function syncShopSheet()', 'function closeShopSheet(').includes("data-cached=\"true\""),
  'the Store confirmation sheet marks a cached portrait while the model reloads');

/* ------------------------------------------- insufficient funds return flows */
ok(menu.includes('let shopShortReturn = null') && menu.includes("e.target.closest('#shop-sheet-bucks') && shopUI.pending"),
  'a Store shortfall remembers exactly which item was being bought');
ok(menu.includes('const returningItem = storeReturn === \'store\' && shopShortReturn ? shopShortReturn : null'), 'Back from the currency page checks for that remembered Store item');
ok(menu.includes('openShopItem(returningItem.kind, returningItem.id);'), 'returning to the Store reopens the same item confirmation');
ok(menu.includes('shopShortReturn = { ...shopUI.pending, scrollTop: storeScreen ? storeScreen.scrollTop : 0 }') && menu.includes('storeScreen.scrollTop = returningItem.scrollTop || 0'),
  'returning to the Store restores the shelf scroll beside the same item');
ok(menu.includes('galleryReturn = { sceneId: previewedBackdrop().id, filter: galleryFilter };'), 'Gallery shortfall keeps the same backdrop preview');
ok(menu.includes("storeReturn = source === 'gallery' ? 'gallery' : 'characters';"), 'the Play confirmation returns to its own screen');
ok(menu.includes("if (from !== 'bucks')") && menu.includes('returning from the currency packs restores the browsed flyer preview'),
  'Play keeps the browsed flyer after a shortfall trip');
ok(menu.includes("if (state.current !== 'bucks') storeReturn = state.current || 'title';"), 'wallet chips link straight to Get Ouch Bucks');

/* --------------------------------------------------------------- catalog data */
const list = storeBundles();
ok(list.length === 5 && STORE_BUNDLES.length === 5, 'all five packs are still present');
ok(list.map((b) => bundleTotal(b)).join(',') === '5000,14000,30000,64000,175000', 'all five pack amounts are unchanged');
ok(list.map((b) => b.id).join(',') === 'pocket-change,a-handful,a-pile,a-heap,ouch-vault', 'the pack order and ids are unchanged');
ok(list.every((b) => bundleTotal(b) === b.base + b.bonus), 'every pack total still equals base plus bonus');
ok(bundleById('a-pile').priceHintUsd === STORE_BUNDLES.find((b) => b.id === 'a-pile').priceHintUsd, 'pricing metadata is preserved');
const main = read('src/main.js');
ok(main.includes('trustOnDevice: !!(window.__OUCH_IAP && window.__OUCH_IAP.trustOnDevice)') && !/trustOnDevice:\s*true/.test(main),
  'real purchases remain disabled unless the native shell explicitly supplies the signed purchase bridge');
ok(renderFn.includes("${enabled ? '' : 'disabled'}"), 'every pack button is rendered disabled unless a live verified price exists');

console.log(`\nPhase 24 store and wallet: ${checks - failures}/${checks} checks passed`);
if (failures) process.exit(1);
