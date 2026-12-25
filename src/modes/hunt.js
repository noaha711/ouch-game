// TARGET HUNT — panels to find and knock flat.
//
// Panels are ordinary challenge props tagged `target`, so they fall with the
// same physics as everything else. The multiplier climbs every four hits, up to
// 3, which rewards clearing the easy panels before hunting the hidden ones.
import { TARGET_POINTS, num, commonEvent } from './points.js';
import { registerMode } from './registry.js';

const STEP = 4;
const STEP_BONUS = 0.5;
const MAX_MULT = 3;

export default registerMode({
  id: 'hunt',
  label: 'TARGETS',
  catalog: { one: 'THROW', many: 'THROWS' },

  state: (def) => ({
    hits: 0,
    bonusHits: 0,
    npcHits: 0,
    targets: def && def.layout && def.layout.type === 'hunt' ? 8 : 0,
  }),

  event(ctx, kind, data = {}) {
    const st = ctx.st;
    if (kind !== 'target') return commonEvent(ctx, kind, data);
    const tag = TARGET_POINTS[data.tag] ? data.tag : 'plain';
    const step = Math.floor(st.hits / STEP);
    const mult = Math.min(MAX_MULT, 1 + step * STEP_BONUS);
    st.hits += 1;
    if (tag === 'bonus') st.bonusHits += 1;
    if (tag === 'npc') st.npcHits += 1;
    const gain = Math.round(TARGET_POINTS[tag] * mult);
    ctx.add(gain);
    const label = tag === 'bonus' ? 'BONUS' : tag === 'hidden' ? 'HIDDEN' : tag === 'npc' ? 'BYSTANDER' : 'TARGET';
    return ctx.note(`${label} +${gain}${mult > 1 ? ` ×${mult}` : ''}`);
  },

  throwEnd: () => ({ pins: 0, closed: true, runOver: false, frame: 1, text: '', nextFrame: false }),

  progress(ctx) {
    const st = ctx.st;
    const left = Math.max(0, (st.targets || 0) - st.hits);
    return st.targets ? `${left} PANEL${left === 1 ? '' : 'S'} LEFT · ${num(st.score)} PTS` : `${num(st.score)} PTS`;
  },

  extra(ctx) {
    const st = ctx.st;
    const bonus = st.bonusHits ? ` · ${st.bonusHits} BONUS` : '';
    const people = st.npcHits ? ` · ${st.npcHits} PEOPLE` : '';
    const of = st.targets ? `${st.hits} / ${st.targets}` : `${st.hits}`;
    return `${of} HITS${bonus}${people}`;
  },

  lines(ctx) {
    const st = ctx.st;
    return [`${st.hits} TARGETS · ${st.bonusHits} BONUS`, `${st.npcHits} BYSTANDERS HIT`];
  },

  world: {
    /** A bystander taken out by the body is the best target on the street. */
    npc({ rules, helpers }) {
      const note = rules.event('target', { tag: 'npc' });
      if (!note) return;
      const at = helpers.pelvis();
      helpers.floater(note.text, at.x, at.y + 1.6, at.z);
      helpers.refresh();
    },

    /** Panels score the moment they are knocked flat, once each. */
    frame({ c, rules, helpers }) {
      let scored = 0;
      for (const prop of c.props) {
        if (prop.challengeTag !== 'target' || prop.scored) continue;
        if (!helpers.knockedOut(prop)) continue;
        prop.scored = true;
        scored += 1;
        const tag = (prop.challenge && prop.challenge.target) || 'plain';
        const note = rules.event('target', { tag });
        if (note) {
          const home = prop.home.pos;
          helpers.floater(note.text, home.x, home.y + 1.3, home.z);
        }
      }
      // one redraw for the whole sweep, so the strip shows the new total on the
      // same frame the panel goes over instead of a frame later
      if (scored) helpers.refresh();
    },
  },
});
