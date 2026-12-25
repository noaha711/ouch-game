// HUMAN PINBALL — bumpers, multipliers and the bonus zone.
//
// A bumper inside three seconds of the last one builds a combo; the multiplier
// is 1 + 0.5 per link, capped at 4. The bonus zone is a landing pad, so it pays
// through the shared `pad` handler like any other zone.
import { num, commonEvent } from './points.js';
import { registerMode } from './registry.js';

const COMBO_WINDOW = 3;

export default registerMode({
  id: 'bumper',
  label: 'BUMPERS',
  catalog: { one: 'THROW', many: 'THROWS' },

  state: () => ({ bumps: 0, bestMult: 1, lastBumpAt: -99, combo: 0, padHit: false }),

  event(ctx, kind, data = {}) {
    const st = ctx.st;
    if (kind === 'bump') {
      st.bumps += 1;
      const now = Number.isFinite(data.t) ? data.t : 0;
      st.combo = now - st.lastBumpAt <= COMBO_WINDOW ? st.combo + 1 : 1;
      st.lastBumpAt = now;
      const mult = Math.min(4, 1 + (st.combo - 1) * 0.5);
      st.bestMult = Math.max(st.bestMult, mult);
      const gain = Math.round(250 * mult);
      ctx.add(gain);
      return ctx.note(mult > 1 ? `×${mult} BUMP +${gain}` : `BUMP +${gain}`);
    }
    return commonEvent(ctx, kind, data);
  },

  throwEnd: () => ({ pins: 0, closed: true, runOver: false, frame: 1, text: '', nextFrame: false }),

  progress: (ctx) => `${num(ctx.st.score)} PTS`,

  extra: (ctx) => `${ctx.st.bumps} BUMPS · BEST ×${ctx.st.bestMult}`,

  lines: (ctx) => [`${ctx.st.bumps} BUMPERS HIT`, `BEST MULTIPLIER ×${ctx.st.bestMult}`],

  world: {
    /** A bumper contact, counted once per bumper per third of a second. */
    bump({ c, rules, helpers, prop, t }) {
      if (!prop || prop.challengeTag !== 'bumper') return true;
      if (t - (prop.lastBump || -99) < 0.35) return true;
      prop.lastBump = t;
      const note = rules.event('bump', { t });
      if (note) {
        const at = prop.body.translation();
        helpers.floater(note.text, at.x, at.y + 1.3, at.z);
      }
      helpers.refresh();
      return true;
    },
  },
});
