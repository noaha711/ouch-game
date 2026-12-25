// Audio lazy-pack model — plain node, no browser.
//
// The sample bank keeps the 227 shared takes at unlock and defers the two
// level-only packs (`uj` Urban Jungle = 12 takes / ~20 MB, `wp` Splash World =
// 18 takes / ~20 MB) until that level first asks for a sound. This test models
// fetch and decode asynchronously to check the counts, the concurrency limit,
// the priority jump when a pack is triggered, and the fallback return value
// that lets the caller use its synth while the pack loads.
import { createSampleBank } from '../src/samples.js';
import { AUDIO_LIBRARY } from '../src/audio-library.js';

const checks = [];
let failed = 0;
function check(name, ok, detail = '') {
  checks.push({ name, ok });
  if (!ok) failed += 1;
  console.log(`${ok ? '  ok' : 'FAIL'}: ${name}${detail ? ` (${detail})` : ''}`);
}

const byGroup = {};
for (const t of AUDIO_LIBRARY) byGroup[t.group] = (byGroup[t.group] || 0) + 1;
const sharedCount = AUDIO_LIBRARY.length - byGroup.ambience - byGroup.uj - byGroup.wp;

function makeHarness() {
  const fetched = [];
  const stats = { active: 0, maxActive: 0, decoded: 0 };
  globalThis.fetch = async (url) => {
    fetched.push(String(url));
    stats.active += 1;
    if (stats.active > stats.maxActive) stats.maxActive = stats.active;
    await new Promise((r) => setTimeout(r, 2));
    return {
      ok: true,
      status: 200,
      arrayBuffer: async () => {
        await new Promise((r) => setTimeout(r, 2));
        stats.active -= 1;
        return new ArrayBuffer(16);
      },
    };
  };
  const ctx = {
    state: 'running',
    currentTime: 0,
    decodeAudioData: async () => {
      stats.decoded += 1;
      return { duration: 1, sampleRate: 44100, length: 44100, numberOfChannels: 1 };
    },
  };
  const bank = createSampleBank({
    ctx,
    busOf: () => ({ gain: { value: 0 } }),
    concurrency: 2,
  });
  const waitReady = async (limitMs = 4000) => {
    const until = Date.now() + limitMs;
    while (bank.status().ready !== true && Date.now() < until) await new Promise((r) => setTimeout(r, 5));
    return bank.status().ready === true;
  };
  return { bank, fetched, stats, waitReady };
}

/* ---- 1. startup loads only the shared library, packs wait for a request ---- */

{
  const { bank, fetched, stats, waitReady } = makeHarness();
  bank.load();
  check('the shared library is queued first in family order', fetched[0]?.startsWith('/audio/voice/') === true, fetched[0] || 'none');
  check('startup finishes with the shared takes', (await waitReady()) === true);
  check('startup decodes only the shared takes', bank.status().loaded === sharedCount, `${bank.status().loaded}/${sharedCount}`);
  check('startup fetches no deferred pack', !fetched.some((u) => u.includes('/audio/uj/') || u.includes('/audio/wp/')), '');
  check('decode concurrency stays at the limit', stats.maxActive <= 2 && stats.maxActive === 2, `max ${stats.maxActive}`);
  check('each recording is fetched and decoded once at startup', fetched.length === sharedCount && stats.decoded === sharedCount, `${fetched.length} fetched, ${stats.decoded} decoded`);
  check('nothing failed to decode', bank.status().failed === 0, `${bank.status().failed} failed`);

  const wpPlay = bank.play('wp:crowd', { reserve: false });
  check('a missing Splash sound returns false so the synth can cover it', wpPlay === false);
  check('the Splash pack finishes on its own', (await waitReady()) === true);
  check('the Splash pack is fetched when asked', fetched.filter((u) => u.includes('/audio/wp/')).length === byGroup.wp, `${fetched.filter((u) => u.includes('/audio/wp/')).length}/${byGroup.wp}`);
  check('the Urban pack is still untouched', !fetched.some((u) => u.includes('/audio/uj/')), '');
  check('the Splash sound is ready after its pack loads', bank.ready('wp:crowd') === true);
  check('shared plus Splash is 245 takes', bank.status().loaded === sharedCount + byGroup.wp, `${bank.status().loaded}`);

  const ujPlay = bank.play('uj:birds', { reserve: false });
  check('a missing Urban sound also falls back to the synth', ujPlay === false);
  check('the bank finishes after the Urban pack loads', (await waitReady()) === true);
  check('the Urban pack is fetched when asked', fetched.filter((u) => u.includes('/audio/uj/')).length === byGroup.uj, `${fetched.filter((u) => u.includes('/audio/uj/')).length}/${byGroup.uj}`);
  check('all non-ambience takes are decoded after both packs', bank.status().loaded === AUDIO_LIBRARY.length - byGroup.ambience, `${bank.status().loaded}/${AUDIO_LIBRARY.length - byGroup.ambience}`);
  check('no ambience is decoded by the bank', stats.decoded === AUDIO_LIBRARY.length - byGroup.ambience, `${stats.decoded} decoded`);
  check('the Urban sound is ready', bank.ready('uj:birds') === true);
}

/* ---- 2. a pack asked for mid-load jumps ahead of the waiting shared takes ---- */

{
  const { bank, fetched, stats, waitReady } = makeHarness();
  bank.load();
  bank.play('wp:crowd', { reserve: false });
  await waitReady();
  const firstWp = fetched.findIndex((u) => u.includes('/audio/wp/'));
  const firstWater = fetched.findIndex((u) => u.includes('/audio/water/'));
  check('a triggered pack jumps ahead of the shared queue tail', firstWp >= 0 && firstWp < firstWater && firstWp <= 2, `wp at ${firstWp}, water at ${firstWater}`);
  check('the full library still finishes', bank.status().loaded === sharedCount + byGroup.wp, `${bank.status().loaded}`);
  check('the jump does not break the concurrency limit', stats.maxActive <= 2, `max ${stats.maxActive}`);
}

console.log(`\nAudio lazy packs: ${checks.length - failed}/${checks.length} checks passed`);
if (failed) process.exit(1);
