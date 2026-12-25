# OUCH — iOS and Android cross-platform audit (Phase 21)

Date: 24 December 2026. Scope: prepare the shared web codebase for a future
App Store and Google Play release from one game, without converting OUCH into a
native app yet. No Capacitor package, native project or store SDK was added.

Evidence tags used below:

| Tag | Meaning |
| --- | --- |
| **SOURCE** | Read in the source in this phase. |
| **TEST** | An automated Node test in `test/` proves it, headlessly. |
| **BROWSER** | Checked in the desktop preview browser with Playwright in this phase. |
| **DEVICE** | A physical iPhone, iPad or Android device. **None was used.** |

No frame-rate, battery, thermal, touch-latency, GPU or WebGL-driver measurement
on a real phone or tablet exists for this phase. Anything that depends on real
mobile hardware is an **untested assumption**, not a verified result.

---

## 1. Summary

Six confirmed cross-platform gaps were fixed in shared code, three new modules/
tests were added, and no character, level, gameplay rule, menu, visual, price or
save format was changed.

| # | Confirmed issue | Severity | Fix |
| --- | --- | --- | --- |
| 1 | `hasWebGLSupport()` accepted WebGL 1. Three r169 only creates WebGL 2 renderers, so a WebGL 1-only device passed the probe, then the renderer threw and the whole page landed on the recovery card instead of the menu-only shell. | High | Probe asks for `webgl2` only (`src/main.js`). Test + browser simulation below. |
| 2 | The aim arc used `Array.prototype.at()` (Safari 15.4+). On older iOS the predicted arc would throw inside the drag handler. | Medium | Replaced with index access; source guard test forbids `.at(` in `src/`. |
| 3 | Mobile atlas sizing tested `/Android\|iPhone\|iPad\|Mobile/i`. iPadOS 13+ sends a Macintosh user agent with touch points, so iPads asked for the full-size character atlas. | Medium | Shared `isMobileDevice()` in `src/platform.js`, used by `src/menu.js` (3 places) and `src/studio.js`. |
| 4 | Purchases were Apple-shaped only: Google Play states (`approved`, `owned`, `finished`, `purchaseState` 1/2/0) normalised to failed; `sku`, `orderId`, `purchaseToken` ignored; Android plugins not looked up; Google restore and consume/acknowledge missing; verifier received no purchase token. | High for release | Store-neutral `src/purchases.js`: tolerant states, numeric state per store, Google provider/lookup/restore/finish, token in verification body. Apple path preserved. |
| 5 | No rewarded-ads interface existed for a future iOS/Android ad SDK. | High for release | New `src/ads.js`: platform-neutral provider contract, web-unavailable, native bridge and sandbox provider; rewards pay only through `wallet.grant()` (once per reward id). Not wired to any UI yet. |
| 6 | Ten modules each carried their own `localStorage` probe, with no seam for a native shell. | Medium | New `src/platform.js` `createKeyValueStore()` (native bridge → localStorage → session memory). Migrated wallet, roster, shop, missions, backdrops, career, dailyLaunch, challenges and ledger. |

Checks run after the last edit:

- `node test/run-all.mjs --group unit --json tmp/p21-unit.json`: **76/76 passed**
  (0 failed, 0 timed out, 0 errors; 35.8 s). New tests `platform`, `store-mobile`,
  `ads` pass; existing `store`, `save`, `wallet`, `daily-launch`, `missions`,
  `menu-first-tap` and all others still pass.
- `npm run build`: **passed** in 5.11 s. Chunks: `vendor-rapier` 2,056 kB
  (761 kB gzip), `menu` 815 kB (238 kB gzip), `levels` 694 kB (229 kB gzip),
  `vendor-three` 632 kB (163 kB gzip), `index` CSS 517 kB (99 kB gzip).
- **BROWSER** on the desktop preview: normal boot reported
  `__ouch.platform() = { os: 'web', shell: 'web', isNative: false, isMobile: false }`,
  WebGL 2 available, no page errors. With `getContext('webgl2')` forced to
  `null` and a stub returned for `webgl`, the page loaded the **full title menu**
  (PLAY, CHALLENGE ARENA, STORE, gallery, radio, options, etc.), the recovery
  card stayed hidden and there were **no page errors**. Screenshot:
  `files/p21-webgl1-menu.png`. This simulates a WebGL 1-only device's probe
  result in Chromium; it is not a real WebGL 1 phone or iOS Safari.
- Backups of every edited source file are in `tmp/p21-backup/`.

---

## 2. Area-by-area audit

### 2.1 iOS Safari and Android Chrome compatibility

**SOURCE / TEST (verified):**

- CSS already sets `-webkit-user-select`, `user-select`,
  `-webkit-tap-highlight-color`, `-webkit-text-size-adjust: 100%` and
  `text-size-adjust: 100%`; `-webkit-backdrop-filter`/`backdrop-filter`;
  `touch-action: none` for gameplay, `pan-y` for menus; `dvh` heights and no
  `100vh` (test guard).
- No use of `structuredClone`, `crypto.randomUUID`, `Object.hasOwn`,
  `String.prototype.replaceAll` or unguarded `ResizeObserver` was found in
  `src/` (searched). `setPointerCapture` calls are guarded; `sessionStorage`
  reads in `src/main.js` and the inline route script in `index.html` are inside
  `try/catch`.
- `Array.prototype.at()` was the one recent API in a game-critical path; it is
  removed and guarded by `test/platform.mjs`.
- The build is Vite 5 with `base: './'`, so assets resolve relative to the
  bundled file in a WKWebView or Android WebView.

**Untested:** no run in iOS Safari, Android Chrome, Firefox, Samsung Internet,
WKWebView or Android WebView. Practical minimum baseline is **iOS 15.4+**
(WebGL 2 arrived in iOS 15; `dvh` needs Safari 15.4) and a current Android
Chrome with WebGL 2; older browsers are not supported by the 3D view. Real
Safari bugs (audio unlock, WKWebView storage, viewport resize during rotation)
can only be confirmed on hardware.

### 2.2 WebGL rendering, shaders, textures and GLB models

**SOURCE / TEST / BROWSER (verified):**

- three 0.169.0 requires WebGL 2; the startup probe now matches that (fix 1).
- Lost/restored WebGL context handling already exists in `src/gfx.js`
  (`webglcontextlost`/`webglcontextrestored`, from Phase 17).
- Custom shader code is limited to `onBeforeCompile` hooks in
  `src/characterShading.js` and `src/park.js`, and `ShaderMaterial` in
  `src/characterShading.js` and `src/distantLand.js`. No post-processing
  composer or float/half-float render target was found by search.
- `characterShading.js` guards `WEBGL_debug_renderer_info`, respects
  `renderer.capabilities.maxTextureSize`, and `getMaxAnisotropy()` clamps
  anisotropy; requesting more anisotropy is clamped by WebGL anyway.
- Mobile character atlas selection no longer misses iPadOS (fix 3).
- GLB characters load through `src/skinnedHero.js`: bounded LRU cache,
  pre-emptible queue, a shipping builder fallback if a GLB is slow or fails,
  and disposal helpers. Existing flyer-selection, skinned-cache and
  skinned-hero tests pass in the 76-test run.

**Untested:** shader compilation and precision on Apple GPU, Adreno and Mali;
texture memory on low-RAM devices; real GLB decode time over mobile network or
from bundled assets; context-loss behaviour on a real iPhone (memory pressure
is the reason the handler exists).

### 2.3 Ragdoll physics and collision systems

**SOURCE / TEST (verified):**

- One engine on both platforms: `@dimforge/rapier3d-compat` 0.14.0 (WASM) from a
  single shared wrapper (`src/ragdoll.js`); no platform branches.
- Stress and gameplay tests from Phases 19–20 remain in place and the unit
  group is 76/76.

**Untested:** WASM startup and step time on low-end Android CPUs, fixed-step
behaviour under thermal throttling, contact counts with a large crowd on a
phone. Measure with Chrome remote debugging on a cheap Android device and with
Xcode Instruments on an older iPhone before release. If the step budget is
missed, reduce NPC/ragdoll counts through the existing device profile rather
than forking behaviour per platform.

### 2.4 Touchscreen controls and single-tap button responsiveness

**SOURCE / TEST (verified):**

- Pointer events drive the sling, stick and UI; menu taps use a capture-phase
  handler in `src/main.js`; `touch-action` is set per surface; 44 px+ hit areas
  on HUD pills via pseudo-element insets; Phase 20 fixed the main-menu first-tap
  swallowing bug and `test/menu-first-tap.mjs` (45 checks) still passes.
- Audio unlock listens in the capture phase for `pointerdown`, `pointerup`,
  `mousedown`, `touchstart`, `touchend`, `click`, `keydown`, `wheel`, plus
  `visibilitychange`, `focus` and `pageshow` (`installAudioUnlock` in
  `src/main.js`), so the first touch of any kind resumes sound.
- Double-tap zoom and page pinch-zoom are disabled globally through the viewport
  meta and touch-action; this is intentional for gameplay but is an
  accessibility trade-off to remember at review.

**Untested:** real touch latency, tap accuracy near notches and curved edges,
palm rejection, iOS Safari first-tap behaviour, and foldable cover-screen touch.
`menu-first-tap` and the stress runs prove logic and headless DOM behaviour,
not the feel on glass.

### 2.5 Resolutions, aspect ratios, tablets and foldables

**SOURCE / TEST (verified):**

- `pixelRatioCap()` keeps phones under about 1.05 MP and large displays under
  1.45 MP; `deviceProfile()` chooses the lighter phone profile; CSS has compact
  (320 px), normal and expanded tablet tiers and `test/mobile-profile.mjs`
  passes on eight device sizes; the Phase 15 foldable rebuild path
  (`requestViewportUpdate` → `onResize`) keeps one coalesced resize path.
- Safe-area padding, scrollable menu screens (`margin: auto auto`) and the
  landscape scrolling fix from the earlier mobile audit remain.

**Untested:** real iPad Split View/Stage Manager resizing, real foldable
unfold/refold, Android display-size and font-scale settings, and any device with
a unusual aspect ratio (e.g. 21:9 or 4:3 tablets).

### 2.6 Landscape orientation and safe-area positioning

**SOURCE / TEST (verified):**

- `index.html` viewport includes `viewport-fit=cover`; 208 uses of
  `env(safe-area-inset-*)` exist in `style.css`; heights use `dvh`; the manifest
  declares `orientation: "any"`; the game and menus have separate
  touch/scrolling rules per orientation.
- `test/platform.mjs` guards `viewport-fit=cover`, safe-area use and absence of
  `100vh`.

**Untested:** notch, Dynamic Island and home-indicator insets on a real iPhone;
Android gesture-navigation insets in a WebView; what happens when orientation is
changed during a shot or modal. `env(safe-area-inset-*)` resolves to 0 in a
desktop browser, so the browser check cannot prove insets.

### 2.7 Mobile GPU, CPU, RAM and battery performance

**SOURCE / TEST (verified):**

- Pixel budget, light phone profile, gallery preview capped at 30 fps and paused
  when hidden, audio node cleanup, lazy audio groups and GLB disposal are in
  place; the earlier mobile audit's leak review found no unbounded growth.
- Audio: `src/samples.js` defers `uj`/`wp` groups and ambience, and loads level
  packs on first use (`audio-lazy` test passes). The decoded library is still
  large if every group is used — the earlier model measured 265 takes, about
  120 MB of float32 PCM for the whole library. Lazy loading reduces startup
  work; there is still **no total decoded-memory cap**.
- The production bundle is dominated by Rapier (2,056 kB raw / 761 kB gzip) and
  the menu/levels chunks (815 kB and 694 kB raw). They are loaded as separate
  chunks by Vite, but they stay in memory once loaded.

**Untested / open:** no trustworthy frame-rate, GPU time, CPU time, RAM peak or
battery measurement exists for any phone. The earlier emulation sample reported
about **1,147 draw calls** for the city at phone size — the top performance risk
left, and a candidate for merging more static geometry or reducing material
count. Check peak memory and jetsam on iOS, and thermal throttling on a long
Android session, before submission.

### 2.8 Audio playback and device-specific restrictions

**SOURCE / TEST (verified):**

- First gesture unlock resumes the context on any input and on return to the
  page; `usePlaybackSession()` sets `navigator.audioSession.type = 'playback'`
  inside `try/catch` (retried on unlock) where supported.
- Music uses `MediaElementSource` + `GainNode`, not `el.volume`, so the iOS
  hardware volume limit is not hit; volume and mute also apply to speech
  synthesis where the browser allows it.
- Playlist direct localStorage access remains in `src/audio.js` (not migrated
  this phase), wrapped in `try/catch`.

**Untested / limitations:**

- Speech synthesis sits outside Web Audio. On iOS Safari `SpeechSynthesisUtterance.volume`
  is ignored and `cancel()` behaviour is unreliable. In a WKWebView shell the
  native `AVAudioSession` category must be configured for playback (e.g. in the
  AppDelegate or a Capacitor audio plugin); otherwise the ringer/silent switch
  can silence the game.
- No physical-device test of first-tap sound, phone-call interruption, Bluetooth
  route changes or backgrounding. Background music playback is not a requirement
  and should be stopped when the app is backgrounded in the native shell.

### 2.9 Save data and player progression

**SOURCE / TEST (verified):**

- Saves are versioned slots with a `.bak` mirror (`src/save.js`, `test/save.mjs`
  51 checks). Keys include `ouch.wallet.v1`, `ouch.roster.v1`,
  `ouch.levels.v1`, `ouch.missions.v1`, `ouch.backdrops.v1`,
  `ouch.career.v1`, `ouch.challenges.v1`, `ouch.launch.v1`, `ouch.iap.v1`.
- New `createKeyValueStore()` returns, in order: a synchronous native bridge
  (`window.OuchNative.storage` with `get`/`set`/`remove`), then `localStorage`,
  then an in-memory store for the session. Injected stores still win, so tests
  and existing backups are unchanged.
- Migrated to the shared store: wallet, roster, shop, missions, backdrops,
  career, dailyLaunch, challenges, ledger. A full unit run passes.
- An async bridge (for example Capacitor Preferences) is rejected because save
  slots are synchronous; the shell will need a synchronous preload/boot copy or
  an async save rewrite.

**Untested / remaining:**

- Direct `localStorage` use remains in `src/audio.js` (music playlist),
  `src/hints.js`, `src/bests.js`, `src/menu.js` (options), `src/main.js` (daily
  prize pending) and `src/roster.js` (dev volume-two key); `index.html` uses
  `sessionStorage` for the one-session route guard. These should move to the
  shared store before or during native packaging.
- iOS Safari/PWA can evict web storage after about seven days of non-use; a
  native WKWebView app is more durable but its data still goes if the user
  deletes the app. There is no cloud save or account sync yet.
- No real-device test of a low-storage/private-mode browser, storage quota
  errors, or multiple app instances writing at once.

### 2.10 Asset loading and memory management

**SOURCE / TEST (verified):**

- GLB loading uses a bounded, pre-emptible cache with disposable resources and a
  fallback builder; audio decoding loads shared takes first and defers level
  packs (`LOAD_ORDER` / `LAZY_GROUPS` in `src/samples.js`); textures respect the
  device maximum and anisotropy is clamped.
- Tests `audio-lazy`, `audio-memory`, `skinned-cache`, `skinned-hero`,
  `skinned-priority` and `flyer-selection` pass in the 76-test run.

**Untested:** peak JS/WASM/GPU memory on a 3–4 GB Android phone or an older
iPhone; network-loading behaviour (assets are bundled, not streamed); first
frame time with cold cache. Add a decoded-PCM cap and measure jetsam before
submitting an iPhone build.

### 2.11 Future native packaging (Capacitor or another wrapper)

Not done in this phase, by request. Current architecture is ready for a thin
wrapper:

- No game module imports a platform SDK. Only `src/platform.js`,
  `src/purchases.js` and `src/ads.js` touch `window.Capacitor` or a native
  bridge, and all three are injectable for tests.
- `vite.config.js` already uses `base: './'`, so the built `dist/` runs from
  `capacitor://localhost` or an Android WebView asset loader without absolute
  URL changes. Chunks are separate files under `dist/assets/`.
- The game reads its level and route from query parameters and the route script
  handles `index.html`/`studio.html` in the same relative way.

Packaging checklist when the native step starts (each item is a requirement,
not done yet):

1. Add `@capacitor/core`, `@capacitor/cli`, `@capacitor/ios` and
   `@capacitor/android` at versions compatible with each other; keep the game
   build command as `npm run build`; set `webDir: 'dist'`.
2. Configure app id/name, `server.androidScheme: 'https'`, `allowNavigation`
   only for the receipt-verification endpoint (HTTPS), and disable cleartext.
3. Add native bridges before shipping:
   - a **synchronous** `window.OuchNative.storage` adapter over
     `UserDefaults`/`SharedPreferences` (or preload the saved keys and write
     through), migrating the remaining direct `localStorage` keys;
   - `window.__OUCH_IAP` with `verifyUrl` (never ship `trustOnDevice: true` for
     Play; Apple StoreKit 2 on-device trust only if deliberately chosen);
   - a thin `OuchAds` plugin exposing `showRewarded({ placementId })` if
     rewarded ads are added (see 2.12).
4. Native project settings: iOS `Info.plist` supported orientations (the game
   currently supports portrait and landscape; choose the shipping set), status
   bar style, `AVAudioSession` playback category, WKWebView storage and
   background behaviour; Android manifest orientation, exported activity,
   `INTERNET` (verification) and `AD_ID` only if ads are used; current target
   API level and 16 KB native page-size support for plugins (check Play Console
   requirements at submission time).
5. Replace web launch assets with native app icon and splash assets; the web
   manifest has no `apple-touch-startup-image`, `id`, `display_override` or
   `screenshots`, which matters for PWA install polish more than for a native
   shell.
6. Signing: Apple Developer Program, certificates and provisioning profiles,
   App Store Connect record; Google Play Console account, Play App Signing and
   an Android App Bundle (`.aab`).
7. Re-run the full test suite and build, then do a device pass on at least one
   older iPhone, one current iPhone, one small Android phone and one Android
   tablet/foldable. The existing service-worker-free web build needs no special
   handling in a native shell.
8. Release hardening to decide before submission (not changed this phase,
   because they affect current gameplay/testing):
   - `TEST_LEVEL_ACCESS = ['waterpark', 'themepark']` in `src/shop.js` gives
     free access to both paid levels in every build, including production.
     Empty it (or gate it on `import.meta.env.DEV`) for the real release.
   - `?diag=1` enables diagnostics (`installDiagnostics()`) even in a production
     build, exposing dev hooks such as `window.__ouch`. Keep it dev-only or
     remove the query escape hatch for store builds. `?store=test` is already
     DEV-only.
   - Confirm the temporary dev keys (`ouch.dev.vol2`, test-level paths) are not
     reachable by regular players.

### 2.12 In-app purchases and rewarded advertisements (future stores)

**Purchases — `src/purchases.js` (SOURCE / TEST):**

- One API for the shop: `kind` (`native` / `sandbox` / `web`), `store`
  (`apple` / `google` / `web` / `sandbox`), `available()`, `canRestore()`,
  `loadProducts()`, `purchase(bundleId)`, `restore()`.
- Product ids are unchanged and permanent: `com.almeida.ouch.bucks.pocket`,
  `.handful`, `.pile`, `.heap`, `.vault`. Both stores must create the same five
  product ids as consumable one-time products with matching prices.
- Apple path: existing `StoreKit` / `InAppPurchases` / `NativePurchases`
  plugins, `restorePurchases`, `finishTransaction`, Apple transaction ids and
  `transactionState` numbers (0/4 pending, 1/3 purchased, 2 failed). Existing
  `test/store.mjs` checks pass unchanged.
- Google path (new): `Billing` / `PlayBilling` / `InAppPurchases` /
  `NativePurchases` plugins on Android, `sku`/`orderId`/`purchaseToken` fields,
  `purchaseState` 1 purchased, 2 pending, 0 failed, words `approved`/`owned`/
  `finished` accepted, restore via `queryPurchases`/`queryPurchasesAsync`/
  `getPurchases`, finish prefers `consumePurchase`/`consumeAsync` for consumable
  currency bundles and falls back to `acknowledgePurchase`. Acknowledgement /
  consumption errors never remove an already paid grant; the ledger remains the
  truth. A token-only purchase uses the purchase token as the ledger key.
- Verification: with `verifyUrl`, the POST body carries `transactionId`,
  `productId`, `receipt`, `purchaseToken`, `store` and `platform`; response
  `{ ok: true }` or `{ valid: true }` grants. Without a URL, only
  `trustOnDevice: true` grants (use only where the store's own signed
  transaction is trusted). The ledger refuses a repeated transaction id, and
  the wallet refuses a repeated claim id underneath it.
- `test/store-mobile.mjs` covers Google product lookup, purchase, sheet states,
  pending/failed numeric states, duplicate order ids, restore, verifier body,
  missing verifier (no grant), failed finish (grant kept), and plugin lookup on
  Android, iOS and browser environments.

**Still required for a live store release:**

- A server verification endpoint for both stores: verify Apple JWS/receipt with
  the App Store Server API and verify Google `purchaseToken` with the Google
  Play Developer API (`purchases.products.get`). Never grant currency in
  production on the word of the client alone. The client already sends what the
  server needs.
- Apple and Google console setup: paid apps agreement, tax and banking,
  products with the five ids, localized prices, sandbox testers/licence
  testers, and real sandbox purchases on hardware.
- Google pending purchases (`purchaseState 2`) are reported as `pending` today,
  but OUCH has no listener for later purchase updates. Add a plugin purchase
  listener (or poll/query owned purchases on resume) so a pending purchase that
  completes later pays out. Also confirm whether the chosen Android plugin
  consumes purchases and exposes `consumeAsync`; if it only acknowledges, a
  player cannot buy the same bundle twice until it is consumed.
- Apple consumable purchases are not returned by `restorePurchases` (Apple only
  restores non-consumables/subscriptions). That is expected for Ouch Bucks,
  which live in the wallet save; the restore button should not promise to
  recover spent consumables. Keep the ledger for duplicate protection.
- No subscriptions are implemented (and none are needed for the current
  catalogue). If subscriptions are added later, they need their own provider
  fields, renewal handling and store setup.
- Pending purchases, refunds/revocations and chargebacks need a support path;
  the ledger records attempts and paid transactions for diagnostics.

**Rewarded ads — `src/ads.js` (SOURCE / TEST; not wired to UI):**

- Contract for a future native bridge: a plugin
  (`Capacitor.Plugins.OuchAds` or `RewardedAds`) with
  `showRewarded({ placementId }) -> Promise<{ completed, id?, status? }>`.
  AdMob, Google Ad Manager, Unity Ads, AppLovin or a mediation layer stays
  inside that bridge, not in game code.
- `createRewardedAds({ provider, wallet, env, sandbox, config })` exposes
  `kind`, `store`, `available()`, `wallet()` and
  `showReward({ placement, amount, label, claimId })`, returning a status of
  `granted`, `duplicate`, `dismissed`, `failed`, `unavailable` or `busy`.
- Safety rules enforced by tests: browser has no provider and never pays;
  dismissed, failed, unavailable, invalid-amount and missing-wallet calls never
  pay; a second show while one is open returns `busy`; a provider exception
  never pays and releases the lock; rewards go only through `wallet.grant(...)`,
  so a repeated reward id from the ad SDK/server cannot pay twice. Without a
  reward id, each completed show gets a unique claim id (so a duplicated
  callback inside one show still pays once).
- The module is not imported by `main.js`, so it adds nothing to the current
  bundle and no player sees an ad button yet.
- Release requirements before ads ship: choose the network and mediation,
  create ad unit ids per platform, implement the native bridge, add an opt-in
  "watch ad for Ouch Bucks" placement in the UI with clear reward text and
  frequency limits, integrate consent (Google UMP or equivalent) for GDPR/EEA/
  UK, Apple ATT and `PrivacyInfo.xcprivacy` + `SKAdNetworkItems` if tracking,
  Google Play Data Safety and `AD_ID` permission declarations, `app-ads.txt`,
  test ad units in development, and consider server-side verification for
  rewards. Content rating and age-gating implications of ads must be reviewed
  for both stores.

---

## 3. Verification record (what was and was not checked)

Run after the final edit:

| Check | Result |
| --- | --- |
| `node test/platform.mjs` | passed (platform detection incl. iPadOS UA, storage adapter, native bridge priority, async bridge rejection, WebGL 2-only probe guard, no `.at(` anywhere in `src/`, shared mobile helper, safe-area/dvh CSS guards) |
| `node test/store-mobile.mjs` | passed (Google provider, state spellings, numeric states, Apple numeric compatibility, duplicate/restore/finish, verification body, shell lookup, browser never grants) |
| `node test/ads.mjs` | passed (result spellings, web/sandbox/native providers, once-per-reward-id, busy lock, failures, invalid input, plugin lookup, injected provider) |
| `node test/store.mjs`, `test/save.mjs`, `test/wallet.mjs`, `test/daily-launch.mjs`, `test/missions.mjs` | passed |
| `node test/run-all.mjs --group unit` | **76/76 passed** in 35.8 s |
| `npm run build` | passed in 5.11 s |
| BROWSER: desktop normal boot | platform layer reports web/web, WebGL 2 true, no page errors |
| BROWSER: WebGL 2 blocked + WebGL 1 stub | title menu loads, recovery card hidden, no page errors, screenshot `files/p21-webgl1-menu.png` |

Not checked (and not claimed):

- Any physical iOS or Android device, iPad, foldable or Chromebook.
- iOS Safari, Android Chrome, WKWebView, Android WebView, Firefox or Samsung
  Internet.
- Real WebGL driver/shader compilation, GPU timing, frame rate, thermal
  behaviour, RAM peak, battery drain.
- Real touch latency, notch/home-indicator safe areas, real rotation and
  background/foreground transitions.
- Real audio output, silent switch, speech synthesis, phone-call interruption.
- Real StoreKit or Google Play Billing transactions, pending purchase
  completion, refunds, receipt verification server, or console product setup.
- Any real ad SDK, consent flow or reward callback.

---

## 4. Files changed

| File | Change |
| --- | --- |
| `src/platform.js` (new) | `detectPlatform()`, `isMobileDevice()`, `createKeyValueStore()` with native → web → memory order; Capacitor and iPadOS detection |
| `src/ads.js` (new) | Rewarded-ads provider interface, native bridge adapter, web/sandbox providers, once-per-reward-id grants through the wallet |
| `src/main.js` | WebGL 2-only startup probe; `.at()` removed from the aim arc; `__ouch.platform()` diagnostics; imports platform layer |
| `src/purchases.js` | Store-neutral provider (Apple + Google), tolerant state/tx normalisation, Android plugin lookup, Google restore and consume/acknowledge, purchase token in verifier body, `store` getter |
| `src/menu.js`, `src/studio.js` | Mobile atlas detection uses shared `isMobileDevice()` (fixes iPadOS desktop UA) |
| `src/wallet.js`, `roster.js`, `shop.js`, `missions.js`, `backdrops.js`, `career.js`, `dailyLaunch.js`, `challenges.js`, `ledger.js` | Private `safeStorage()` probes replaced by `createKeyValueStore()` |
| `test/platform.mjs` (new) | Platform, storage and source-contract checks |
| `test/store-mobile.mjs` (new) | Google Play/Apple purchase-provider checks |
| `test/ads.mjs` (new) | Rewarded-ads checks |
| `docs/cross-platform-phase21.md` (new) | This report |

Backups: `tmp/p21-backup/` holds the pre-change copies of all 13 edited source
files. No Capacitor dependency, native project, game content, price, level,
character, menu or save format changed.
