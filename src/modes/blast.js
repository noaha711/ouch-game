// EXPLOSIVE FRENZY — the ring of barrels and everything it takes with it.
//
// A detonation pays 120 and climbs by 60 per link in the chain, so a long
// chain beats a wide one. Wreckage pays 40 a prop through the shared handlers.
import { num, commonEvent } from './points.js';
import { registerMode } from './registry.js';

export default registerMode({
  id: 'blast',
  label: 'BARRELS',
  catalog: { one: 'THROW', many: 'THROWS' },

  state: () => ({ detonations: 0, destroyed: 0, bestChain: 0 }),

  event(ctx, kind, data = {}) {
    const st = ctx.st;
    if (kind === 'detonate') {
      st.detonations += 1;
      const chain = Math.max(1, data.chain || 1);
      st.bestChain = Math.max(st.bestChain, chain);
      const gain = 120 + (chain - 1) * 60;
      ctx.add(gain);
      return ctx.note(chain > 1 ? `CHAIN ×${chain} +${gain}` : `BLAST +${gain}`);
    }
    return commonEvent(ctx, kind, data);
  },

  throwEnd: () => ({ pins: 0, closed: true, runOver: false, frame: 1, text: '', nextFrame: false }),

  progress: (ctx) => `${num(ctx.st.score)} PTS`,

  extra: (ctx) => `${ctx.st.detonations} BLASTS · ${ctx.st.destroyed} WRECKED · CHAIN ${ctx.st.bestChain || 0}`,

  lines: (ctx) => [
    `${ctx.st.detonations} DETONATIONS`,
    `${ctx.st.destroyed} OBJECTS WRECKED · BEST CHAIN ${ctx.st.bestChain}`,
  ],

  // scenery pays through the shared `destroy` handler every mode gets
});
