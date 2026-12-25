// HUMAN BOWLING — the body is the ball.
//
// Three frames, two balls a frame. A strike is worth 10 and climbs by 5 for
// every strike in a row; a spare is 13; an open frame pays the pins it knocked.
// Everything is a pure function of "how many pins went down on this ball", so
// the lanes can be tuned without touching the street.
import { num, commonEvent } from './points.js';
import { registerMode } from './registry.js';

const STRIKE_BASE = 10;
const SPARE_BONUS = 3;

export default registerMode({
  id: 'pin',
  label: 'BOWLING',
  catalog: {
    one: 'BALL',
    many: 'BALLS',
    detail: (def) => `${def.frames || 1} FRAMES`,
  },

  state: (def) => ({
    frame: 0,
    frames: [],
    ball: 1,
    framesTotal: Math.max(1, def.frames || 1),
    strikes: 0,
    spares: 0,
    strikeStreak: 0,
    bestFrame: 0,
    pinsThisThrow: 0,
    pinsBefore: 0,
    // pins are paid the moment they fall; these track what is already banked
    ballPaid: 0,
    framePaid: 0,
  }),

  event(ctx, kind, data) {
    const st = ctx.st;
    if (kind === 'pin') {
      st.ballPaid = (st.ballPaid || 0) + 1;
      ctx.add(1);
      return ctx.note('PIN +1');
    }
    return commonEvent(ctx, kind, data);
  },

  /** A ball came to rest: close the frame, advance, or end the run. */
  throwEnd(ctx, info = {}) {
    const st = ctx.st;
    const pins = Math.max(0, Math.round(info.pins ?? st.pinsThisThrow));
    const paid = (st.framePaid || 0) + (st.ballPaid || 0);
    const frame = st.frames[st.frame] || { balls: [], points: 0 };
    frame.balls.push(pins);
    const total = frame.balls.reduce((n, p) => n + p, 0);
    let closed = false;
    let headline = '';
    const firstBall = frame.balls.length === 1;

    if (firstBall && pins >= 10) {
      frame.strike = true;
      closed = true;
      st.strikes += 1;
      st.strikeStreak += 1;
      frame.points = STRIKE_BASE + (st.strikeStreak - 1) * 5;
      headline = st.strikeStreak > 1 ? `STRIKE ×${st.strikeStreak}! +${frame.points}` : `STRIKE! +${frame.points}`;
    } else if (!firstBall && total >= 10) {
      frame.spare = true;
      closed = true;
      st.spares += 1;
      st.strikeStreak = 0;
      frame.points = STRIKE_BASE + SPARE_BONUS;
      headline = `SPARE! +${frame.points}`;
    } else if (!firstBall) {
      closed = true;
      st.strikeStreak = 0;
      frame.points = total;
      headline = `${total} PINS`;
    } else {
      headline = `${pins} DOWN · ONE BALL LEFT`;
    }

    st.frames[st.frame] = frame;
    if (closed) {
      st.bestFrame = Math.max(st.bestFrame, frame.points);
      // the pins already paid 1 each as they fell; the frame bonus pays the rest
      const due = Math.max(0, frame.points - paid);
      if (due) ctx.add(due);
      st.framePaid = 0;
      st.ballPaid = 0;
      st.frame += 1;
    } else {
      st.framePaid = paid;
      st.ballPaid = 0;
    }
    const runOver = st.frame >= st.framesTotal;
    if (runOver) st.finished = true;
    return {
      pins,
      closed,
      runOver,
      frame: Math.min(st.framesTotal, st.frame + 1),
      text: headline,
      nextFrame: closed && !runOver,
    };
  },

  progress(ctx) {
    const down = Math.min(10, Math.max(0, Math.round(ctx.st.pinsThisThrow || 0)));
    return `${down}/10 PINS THIS BALL · ${num(ctx.st.score)} PTS`;
  },

  extra(ctx) {
    const st = ctx.st;
    const spare = st.spares ? ` · ${st.spares} SPARE${st.spares === 1 ? '' : 'S'}` : '';
    return `FRAME ${Math.min(st.framesTotal, st.frame + 1)}/${st.framesTotal} · ${st.strikes} STRIKE${st.strikes === 1 ? '' : 'S'}${spare}`;
  },

  lines(ctx) {
    const st = ctx.st;
    const frames = st.frames.map((f, i) => {
      const mark = f.strike ? 'X' : f.spare ? '/' : String(f.points);
      return `F${i + 1} ${mark}`;
    });
    return [frames.join(' · ') || 'NO FRAMES YET', `${st.strikes} STRIKES · ${st.spares} SPARES`];
  },

  // live pin counting, and the rack going back up when a frame closes
  world: {
    countsPins: true,
    frame({ c, rules, helpers }) {
      let down = 0;
      for (const prop of c.props) {
        if (prop.challengeTag !== 'pin') continue;
        const isDown = helpers.knockedOut(prop);
        if (isDown) down += 1;
        // float and bank a credit at the pin the moment it goes down, once per ball
        if (isDown && !prop.pinCredited) {
          prop.pinCredited = true;
          const at = prop.body.translation();
          const note = rules.event('pin');
          if (note) helpers.floater(note.text, at.x, at.y + 1.3, at.z);
        } else if (!isDown) {
          prop.pinCredited = false;
        }
      }
      const live = Math.max(0, down - c.pinsDown);
      if (live !== rules.state.pinsThisThrow) {
        rules.setPinsLive(live);
        helpers.refresh();
      }
    },
    afterThrow({ c, end, pins, helpers }) {
      if (end && end.closed) helpers.resetPins();
      else c.pinsDown = pins;
    },
  },
});
