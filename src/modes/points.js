// Shared numbers and small helpers for the challenge modes. Every mini-game
// scores in points and formats the same way, so the values live here rather
// than in one mode that the others would have to import sideways.

/** What a target is worth in TARGET HUNT, by how hard it was to find. */
export const TARGET_POINTS = { plain: 100, bonus: 500, hidden: 300, npc: 600 };

/** AIRBORNE ASSAULT's rings, in the order they are laid out. */
export const RING_POINTS = [500, 800, 1200];

export const num = (n) => Math.round(n).toLocaleString('en-US');
export const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));

/** The shape a run starts in. Every mode adds its own fields on top. */
export const baseState = () => ({
  score: 0,
  notes: [],
  finished: false,
  timeBonus: 0,
});

/**
 * Events whose payout does not depend on which mini-game is running: a landing
 * zone pays the same in a stunt run as it does in pinball, and a wrecked
 * prop is a wrecked prop. Modes call this first and fall through to their own
 * handling, so a future mode gets these for free.
 */
export function commonEvent(ctx, kind, data = {}) {
  const st = ctx.st;
  if (kind === 'pad') {
    if (st.padHit) return null;
    st.padHit = true;
    ctx.add(800);
    return ctx.note(`${data.label || 'LANDING ZONE'} +800`);
  }
  if (kind === 'destroy') {
    st.destroyed = (st.destroyed || 0) + 1;
    ctx.add(40);
    return null;
  }
  if (kind === 'bounce') {
    if ((st.bounces || 0) >= 8) return null;
    st.bounces = (st.bounces || 0) + 1;
    ctx.add(250);
    return ctx.note(`BOUNCE ${st.bounces} +250`);
  }
  if (kind === 'distance') {
    st.distance = Math.max(st.distance || 0, Number(data.m) || 0);
    return null;
  }
  return null;
}
