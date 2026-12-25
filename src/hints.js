// First-play-through tips. A tip is shown once, for a few seconds, then it is gone
// for good: after one launch the player knows how to fling, steer and lunge, and the
// bottom of the screen stays clear. The full list lives under HOW TO PLAY.
const SEEN_KEY = 'ouch.hints.seen';

function read(key) {
  try {
    if (typeof localStorage === 'undefined') return {};
    return JSON.parse(localStorage.getItem(key) || '{}');
  } catch (e) {
    return {};
  }
}

function write(key, value) {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(key, JSON.stringify(value));
  } catch (e) { /* private mode: the tip just shows again next time */ }
}

export function createHints({ duration = 4000 } = {}) { // milliseconds on screen
  let seen = read(SEEN_KEY);
  let current = null;
  let until = 0;

  return {
    /** Ask for a tip. Returns the text to show, or '' once it has had its run. */
    offer(id, text, now = performance.now()) {
      if (current === id) {
        if (now < until) return text;
        current = null;
        return '';
      }
      if (current !== null && now < until) return ''; // one tip at a time
      if (seen[id]) return '';
      seen[id] = true;
      write(SEEN_KEY, seen);
      current = id;
      until = now + duration;
      return text;
    },

    /** Forget everything (used by the tests and by "restart level" in dev). */
    reset() {
      seen = {};
      current = null;
      until = 0;
      write(SEEN_KEY, seen);
    },
  };
}
