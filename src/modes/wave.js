// WAVE RIDER — the buoys in the wave pool.
//
// The buoys are plain markers in the def, checked by the shared marker sweep in
// main.js, so this module only prices them: 400 a buoy, +200 when it was the
// next one in the lap, and a time bonus if the lap is finished before the throw
// ends. The wave and water physics are the level's own and are not touched.
import { num, commonEvent } from './points.js';
import { registerMode } from './registry.js';

const BUOY_BASE = 400;
const IN_ORDER_BONUS = 200;
const TIME_BONUS_PER_SECOND = 25;

const buoys = (def) => (def.markers || []).filter((m) => m.kind === 'buoy').length || 4;

export default registerMode({
  id: 'wave',
  label: 'BUOYS',
  catalog: { one: 'THROW', many: 'THROWS' },

  state: () => ({ checkpoints: [], checkpointBonus: 0, padHit: false }),

  event(ctx, kind, data = {}) {
    const st = ctx.st;
    if (kind === 'checkpoint') {
      const index = Number(data.index) || 0;
      if (st.checkpoints.includes(index)) return null;
      const inOrder = st.checkpoints.length === index;
      st.checkpoints.push(index);
      const gain = BUOY_BASE + (inOrder ? IN_ORDER_BONUS : 0);
      ctx.add(gain);
      return ctx.note(`CHECKPOINT ${index + 1} +${gain}`);
    }
    return commonEvent(ctx, kind, data);
  },

  /** Finishing the lap inside the throw pays the time left over. */
  throwEnd(ctx, info = {}) {
    const st = ctx.st;
    if (st.checkpoints.length >= buoys(ctx.def) && !st.timeBonus) {
      st.timeBonus = Math.round(Math.max(0, info.timeLeft || 0) * TIME_BONUS_PER_SECOND);
      ctx.add(st.timeBonus);
    }
    return { pins: 0, closed: true, runOver: false, frame: 1, text: '', nextFrame: false };
  },

  progress: (ctx) => `${num(ctx.st.score)} PTS`,

  extra(ctx) {
    const st = ctx.st;
    const time = st.timeBonus ? ` · TIME +${num(st.timeBonus)}` : '';
    return `${st.checkpoints.length} / ${buoys(ctx.def)} BUOYS${time}`;
  },

  lines(ctx) {
    const st = ctx.st;
    return [
      `${st.checkpoints.length} OF ${buoys(ctx.def)} BUOYS`,
      st.timeBonus ? `TIME BONUS +${num(st.timeBonus)}` : 'NO TIME BONUS',
    ];
  },
});
