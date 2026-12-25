// AIRBORNE ASSAULT — gates to thread, a pad to land on, distance and bounces.
//
// Rings pay in the order they are laid out; the pad, bounces and distance come
// from the shared handlers, so any future stunt mode gets the same maths by
// declaring markers and forwarding the event.
import { RING_POINTS, num, commonEvent } from './points.js';
import { registerMode } from './registry.js';

const DISTANCE_FREE = 35;
const PER_METRE = 6;

/** A challenge can carry its own distance strip, so each level's gate run pays
 *  on the scale of the map it flies over. */
const distanceRate = (def = {}) => ({
  free: Number.isFinite(Number(def.distanceFree)) ? Number(def.distanceFree) : DISTANCE_FREE,
  perMetre: Number.isFinite(Number(def.distancePerMetre)) ? Number(def.distancePerMetre) : PER_METRE,
});

export default registerMode({
  id: 'air',
  label: 'GATES',
  catalog: { one: 'THROW', many: 'THROWS' },

  state: () => ({ rings: [], padHit: false, bounces: 0, distance: 0, distancePaid: 0 }),

  event(ctx, kind, data = {}) {
    const st = ctx.st;
    if (kind === 'ring') {
      const index = Number(data.index) || 0;
      if (st.rings.includes(index)) return null;
      st.rings.push(index);
      const gain = RING_POINTS[Math.min(index, RING_POINTS.length - 1)];
      ctx.add(gain);
      return ctx.note(`RING ${index + 1} +${gain}`);
    }
    return commonEvent(ctx, kind, data);
  },

  /**
   * Distance past the free 35 m is paid at the end of a throw, and only the
   * increase: a second throw that flies further pays the difference, so the
   * run's best flight is paid once and never twice.
   */
  throwEnd(ctx) {
    const st = ctx.st;
    const rate = distanceRate(ctx.def);
    const worth = Math.round(Math.max(0, st.distance - rate.free) * rate.perMetre);
    const gain = worth - (st.distancePaid || 0);
    if (gain > 0) {
      st.distancePaid = worth;
      ctx.add(gain);
    }
    return { pins: 0, closed: true, runOver: false, frame: 1, text: '', nextFrame: false };
  },

  progress: (ctx) => `${num(ctx.st.score)} PTS`,

  extra(ctx) {
    const st = ctx.st;
    const bounces = st.bounces ? ` · ${st.bounces} BOUNCES` : '';
    return `${st.rings.length} / 3 RINGS · ${Math.round(st.distance)} m${bounces}`;
  },

  lines(ctx) {
    const st = ctx.st;
    return [
      `${st.rings.length} OF 3 RINGS · ${st.bounces} BOUNCES`,
      `${Math.round(st.distance)} m FLOWN${st.padHit ? ' · ZONE HIT' : ''}`,
    ];
  },

  world: {
    frame({ c, p, rules, helpers }) {
      // horizontal distance from the sling, so height does not flatter a throw
      const origin = helpers.launchOrigin();
      rules.event('distance', { m: Math.hypot(p.x - origin.x, p.z - origin.z) });
    },
    /**
     * A heavy landing or a rebound is a bounce. The runtime sends every prop
     * contact through here, so the closing speed is what decides: a brush past
     * a crate is not a bounce, a body coming back off one is.
     */
    bounce({ rules, helpers, closing }) {
      if (Math.abs(closing || 0) < 6) return;
      const note = rules.event('bounce');
      if (!note) return;
      const at = helpers.pelvis();
      helpers.floater(note.text, at.x, at.y + 1.2, at.z);
      helpers.refresh();
    },
    /** A hard splash is a bounce: the body skimmed instead of sinking. */
    waterEntry({ rules, helpers, fall }) {
      if (Math.abs(fall || 0) <= 5) return;
      const note = rules.event('bounce');
      if (!note) return;
      const at = helpers.pelvis();
      helpers.floater(note.text, at.x, at.y + 1.2, at.z);
      helpers.refresh();
    },
  },
});
