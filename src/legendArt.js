// A moving vignette for every legendary challenge.
//
// The legend shelf used to be rows of the same text card. Each card now carries
// a small scene on its left: the same job the challenge asks for, played on a
// loop. A launch that travels, a crate that breaks, a chopper that drops, a
// bucket that tips — one look tells a new player what the card is about before
// they read a word.
//
// The scenes are plain SVG plus CSS keyframes (style.css, `.ls-*`). Nothing is
// simulated: a dozen shared keyframes move a handful of shapes, so sixty cards
// cost about as much as one. Only the cards on screen are allowed to run — the
// menu adds `.ls-live` when a card scrolls into view (see renderLegends).

const T = {
  // Bright enough to read at card size on an OLED phone: the old near-black
  // backdrops made the stage look like a missing picture.
  street: { sky: '#1a3048', high: '#2a4c6e', floor: '#213348', ground: '#4d6f92', glow: '#ffb02e' },
  park: { sky: '#0f3a4c', high: '#1c6378', floor: '#164c59', ground: '#47a0b8', glow: '#38d6ff' },
};

const ACCENT = {
  common: '#ffb02e',
  rare: '#5ec8ff',
  epic: '#c084fc',
  legendary: '#ffd166',
};

/** A backdrop with real depth: a graded sky, a glow behind the action, a
 *  skyline or a shoreline on the horizon, and a lit floor with a hard shadow
 *  line where the floor meets the air. Gradient ids carry a counter, because a
 *  shelf holds dozens of these SVGs and a repeated id would steal the first. */
let gradSeq = 0;
function frame(theme, accent) {
  const t = T[theme] || T.street;
  const park = theme === 'park';
  const id = `lsg${gradSeq += 1}`;
  const skyline = park
    ? `<path d="M0 25.4 q5 -2.2 10 0 t10 0 t10 0 t10 0 t10 0 V28.4 H0 Z" fill="#08222b" opacity="0.72"/>`
    : `<path d="M0 28.4 V17.4 h4 v-4.2 h3.4 v4.2 h4.4 v-6.6 h4.2 v6.6 h4.6 v-3.8 h3.6 v3.8 h5.4 v-6 h3.2 v6 h8 v-4.4 h3.2 v10 Z" fill="#0d1724" opacity="0.72"/>`
      + `<g fill="${accent}" opacity="0.36"><rect x="5.2" y="18.6" width="1.1" height="1.1"/><rect x="15" y="15.4" width="1.1" height="1.1"/><rect x="23.4" y="19" width="1.1" height="1.1"/><rect x="32.6" y="16.6" width="1.1" height="1.1"/></g>`;
  return `
    <defs>
      <linearGradient id="${id}s" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="${t.high}"/>
        <stop offset="0.55" stop-color="${t.sky}"/>
        <stop offset="1" stop-color="${t.floor}"/>
      </linearGradient>
      <radialGradient id="${id}g" cx="0.24" cy="0.16" r="0.7">
        <stop offset="0" stop-color="${accent}" stop-opacity="0.34"/>
        <stop offset="0.5" stop-color="${accent}" stop-opacity="0.1"/>
        <stop offset="1" stop-color="${accent}" stop-opacity="0"/>
      </radialGradient>
    </defs>
    <rect x="0" y="0" width="46" height="36" fill="url(#${id}s)"/>
    <rect x="0" y="0" width="46" height="36" fill="url(#${id}g)"/>
    ${skyline}
    <rect x="0" y="28.4" width="46" height="7.6" fill="${t.floor}"/>
    <path d="M0 28.4 H46" stroke="${accent}" stroke-opacity="0.16" stroke-width="2.6"/>
    <path d="M0 28.4 H46" stroke="${t.ground}" stroke-width="1.1"/>
    <path d="M0 29.1 H46" stroke="${accent}" stroke-opacity="0.3" stroke-width="0.5"/>`;
}

/** A shadow on the floor under a grounded figure, so nothing floats. */
function groundShadow(x, y, rx = 3) {
  return `<ellipse class="ls-ground" cx="${x}" cy="${y}" rx="${rx}" ry="${(rx * 0.28).toFixed(2)}" fill="#04070a" opacity="0.46"/>`;
}

/** A short puff of dust where something lands or breaks. */
function puff(x, y, accent, delay = 0.5, size = 8) {
  return `<circle class="ls-puff" cx="${x}" cy="${y}" r="${size * 0.34}" fill="${accent}"
    opacity="0" style="--d:${delay}s;--px:${x}px;--py:${y}px"/>`;
}

/**
 * The flyer, in the game's own colours: NOAH's black hoodie over a white tank,
 * dark jeans and pale trainers, swept hair and round glasses. Same silhouette
 * as the playable model, drawn as filled shapes rather than sticks so it still
 * reads at the size of a card.
 */
function hero(skin = '#e0a47c', hoodie = '#2d3440', jeans = '#44566e') {
  const tank = '#f0efeb';
  const shoe = '#e6ebf0';
  const hair = '#241d1b';
  const rim = '#59606c';
  return `<g class="ls-hero"><g class="ls-hero-pose">
    <ellipse cx="0.1" cy="2.75" rx="1.62" ry="0.92" fill="#12141a" stroke="#8e98a6" stroke-width="0.22" stroke-opacity="0.35"/>
    <path d="M-1.0 6.0 L-1.36 8.2 L-1.56 9.85 M1.0 6.0 L1.34 8.15 L1.5 9.8"
      stroke="#8f9cae" stroke-width="2.16" stroke-linecap="round" fill="none" opacity="0.4"/>
    <path d="M-1.0 6.0 L-1.36 8.2 L-1.56 9.85 M1.0 6.0 L1.34 8.15 L1.5 9.8"
      stroke="${jeans}" stroke-width="1.72" stroke-linecap="round" fill="none"/>
    <rect x="-2.34" y="9.8" width="1.44" height="0.92" rx="0.42" fill="${shoe}"/>
    <rect x="0.92" y="9.75" width="1.44" height="0.92" rx="0.42" fill="${shoe}"/>
    <path d="M-2.3 10.42 h1.36 M0.96 10.37 h1.36" stroke="#9aa2ab" stroke-width="0.3"/>
    <path d="M-2.06 2.62 Q-2.24 4.3 -1.58 6.2 L1.58 6.2 Q2.24 4.3 2.06 2.62 Q0 2.02 -2.06 2.62 Z"
      fill="${hoodie}" stroke="#93a0b0" stroke-width="0.3" stroke-opacity="0.55"/>
    <path d="M-2.0 2.66 Q0 2.16 2.0 2.66 L1.86 3.1 Q0 2.66 -1.86 3.1 Z" fill="${rim}" opacity="0.55"/>
    <path d="M-0.72 2.78 Q0 3.34 0.72 2.78 L0.94 6.12 L-0.94 6.12 Z" fill="${tank}"/>
    <path d="M-0.72 2.78 Q0 3.34 0.72 2.78 L0.8 3.06 Q0 3.62 -0.8 3.06 Z" fill="#ffffff" opacity="0.65"/>
    <path d="M-1.62 6.12 h3.24 v0.52 h-3.24 Z" fill="#1a202b"/>
    <path d="M-1.9 3.0 L-2.46 4.9" stroke="#93a0b0" stroke-width="1.72" stroke-linecap="round" opacity="0.4"/>
    <path d="M1.9 3.0 L2.46 4.9" stroke="#93a0b0" stroke-width="1.72" stroke-linecap="round" opacity="0.4"/>
    <path d="M-1.9 3.0 L-2.46 4.9" stroke="${hoodie}" stroke-width="1.3" stroke-linecap="round"/>
    <path d="M-2.46 4.9 L-2.62 6.25" stroke="${skin}" stroke-width="1" stroke-linecap="round"/>
    <circle cx="-2.66" cy="6.5" r="0.44" fill="${skin}"/>
    <path d="M1.9 3.0 L2.46 4.9" stroke="${hoodie}" stroke-width="1.3" stroke-linecap="round"/>
    <path d="M2.46 4.9 L2.62 6.25" stroke="${skin}" stroke-width="1" stroke-linecap="round"/>
    <circle cx="2.66" cy="6.5" r="0.44" fill="${skin}"/>
    <rect x="-0.48" y="1.1" width="0.96" height="1.72" fill="#a86742"/>
    <circle cx="0" cy="0.1" r="2.14" fill="${skin}"/>
    <path d="M-1.7 1.5 Q0 2.66 1.7 1.5 Q0.9 2.3 0 2.3 Q-0.9 2.3 -1.7 1.5 Z" fill="#b9784f" opacity="0.55"/>
    <path d="M-2.12 0.1 Q-2.16 -2.2 0 -2.14 Q2.12 -2.08 2.08 -0.06 Q1.38 -1.3 0.16 -0.98 Q-1.24 -0.86 -2.12 0.1 Z" fill="${hair}"/>
    <path d="M-1.4 -1.5 Q-0.2 -2.12 1.3 -1.34" stroke="#5c514b" stroke-width="0.34" fill="none" opacity="0.7"/>
    <path d="M-0.9 1.02 Q0 1.62 0.9 1.02 Q0 1.86 -0.9 1.02 Z" fill="#2a1512"/>
    <circle cx="-0.78" cy="0.24" r="0.74" fill="#bcd6e8" opacity="0.34"/>
    <circle cx="0.78" cy="0.24" r="0.74" fill="#bcd6e8" opacity="0.34"/>
    <circle cx="-0.78" cy="0.24" r="0.74" fill="none" stroke="#d9dee4" stroke-width="0.28"/>
    <circle cx="0.78" cy="0.24" r="0.74" fill="none" stroke="#d9dee4" stroke-width="0.28"/>
    <path d="M-0.04 0.24 h0.08 M1.5 0.2 l0.42 -0.1" stroke="#d9dee4" stroke-width="0.24"/>
    <circle cx="-0.7" cy="0.26" r="0.19" fill="#1b1410"/>
    <circle cx="0.7" cy="0.26" r="0.19" fill="#1b1410"/>
  </g></g>`;
}

function crate(x, y, accent, delay = 0.5, size = 6) {
  return `<g class="ls-prop ls-break" style="--d:${delay}s;--x:${x}px;--y:${y}px">
    <rect x="-${size / 2}" y="${-size}" width="${size}" height="${size}" rx="0.9" fill="#c98c4a" stroke="#7d4f22" stroke-width="0.6"/>
    <path d="M-${size / 2} ${-size / 2} H${size / 2} M0 ${-size} V0" stroke="#8a5a28" stroke-width="0.5"/>
    <rect x="-${size / 2}" y="${-size}" width="${size}" height="${size}" rx="0.9" fill="${accent}" opacity="0.12"/>
  </g>`;
}

function car(x, y, body = '#e2644a', delay = 0.5) {
  return `<g class="ls-prop ls-car" style="--d:${delay}s;--x:${x}px;--y:${y}px">
    <path d="M-5 0 V-2.6 L-2.6 -4.2 H2.6 L5 -2.6 V0 Z" fill="${body}"/>
    <rect x="-4.6" y="-2.4" width="9.2" height="2.2" fill="#2b3a4a"/>
    <circle cx="-2.6" cy="0" r="1.2" fill="#0e141b" stroke="#48596b" stroke-width="0.4"/>
    <circle cx="2.6" cy="0" r="1.2" fill="#0e141b" stroke="#48596b" stroke-width="0.4"/>
  </g>`;
}

function bystander(x, y, shirt = '#5ec8ff', delay = 0.8) {
  return `<g class="ls-prop ls-person" style="--d:${delay}s;--x:${x}px;--y:${y}px">
    <path d="M-1.5 0 L-1.95 -4.1 Q0 -4.9 1.95 -4.1 L1.5 0 Z" fill="${shirt}"/>
    <path d="M-1.4 0 L-1.95 3.1 M1.4 0 L1.95 3.1" stroke="#2b3a4a" stroke-width="1.15" stroke-linecap="round" fill="none"/>
    <path d="M-1.62 -3.6 L-2.5 -1.6 M1.62 -3.6 L2.5 -1.6" stroke="${shirt}" stroke-width="1" stroke-linecap="round" fill="none"/>
    <circle cx="0" cy="-5.6" r="1.55" fill="#f0c39a"/>
    <path d="M-1.5 -5.9 Q0 -7.5 1.5 -5.9 Q0 -6.65 -1.5 -5.9 Z" fill="#241d1b"/>
  </g>`;
}

function board(x, y, accent, delay = 0.6) {
  return `<g class="ls-prop ls-board" style="--d:${delay}s;--x:${x}px;--y:${y}px">
    <rect x="-5" y="-9" width="10" height="6" rx="0.6" fill="#243447" stroke="${accent}" stroke-width="0.6"/>
    <path d="M-3.4 -6.6 H3.4" stroke="${accent}" stroke-width="1"/>
    <path d="M-2.6 -3 V0 M2.6 -3 V0" stroke="#48596b" stroke-width="0.8"/>
  </g>`;
}

function heli(x, y, accent, delay = 0.7) {
  return `<g class="ls-prop ls-heli" style="--d:${delay}s;--x:${x}px;--y:${y}px">
    <ellipse class="ls-rotor" cx="0" cy="-8.8" rx="6" ry="0.55" fill="#cfdae5" opacity="0.8"/>
    <path d="M-2.4 -6.4 H2.2 L3.4 -5 H-3.2 Z" fill="#8ea3b8"/>
    <path d="M-2.4 -6.4 H0.6 L0.2 -5 H-2.6 Z" fill="${accent}" opacity="0.85"/>
    <path d="M3.4 -5.6 L7.2 -6.4 L7.2 -5.9 L3.4 -5.1 Z" fill="#7a8ea3"/>
    <path d="M-2.6 -5 V-4.2 M1.8 -5 V-4.2" stroke="#5b6c7e" stroke-width="0.6"/>
    <path d="M-3.6 -4.2 H2.8" stroke="#5b6c7e" stroke-width="0.5"/>
  </g>`;
}

function barrel(x, y, accent, delay = 0.6) {
  return `<g class="ls-prop ls-blast" style="--d:${delay}s;--x:${x}px;--y:${y}px">
    <rect x="-2.2" y="-5.6" width="4.4" height="5.6" rx="0.8" fill="#d9583a" stroke="#8a2f1c" stroke-width="0.5"/>
    <path d="M-2.2 -4 H2.2 M-2.2 -2 H2.2" stroke="#ffd166" stroke-width="0.5" opacity="0.8"/>
    <circle cx="0" cy="-2.8" r="8" fill="${accent}" opacity="0.22" class="ls-boom"/>
  </g>`;
}

function sparks(x, y, color, n = 5) {
  let out = '';
  for (let i = 0; i < n; i += 1) {
    const a = (i / n) * Math.PI * 2;
    out += `<circle class="ls-spark" cx="${x}" cy="${y}" r="0.8" fill="${color}"
      style="--dx:${(Math.cos(a) * 6).toFixed(1)}px;--dy:${(Math.sin(a) * 6).toFixed(1)}px;--d:${(0.06 * i).toFixed(2)}s"/>`;
  }
  return out;
}

function pipRow(x, y, count, accent) {
  let out = '';
  for (let i = 0; i < count; i += 1) {
    out += `<circle class="ls-pip" cx="${x + i * 4.4}" cy="${y}" r="1.3" fill="${accent}" style="--d:${(0.24 * i).toFixed(2)}s"/>`;
  }
  return out;
}

/* ------------------------------------------------------------ the scenes */

function smash(theme, accent, { count = 3, spread = 5, last = false } = {}) {
  let props = '';
  let litter = '';
  for (let i = 0; i < count; i += 1) {
    props += crate(26 + i * spread, 30, accent, 0.42 + i * 0.12);
    litter += groundShadow(26 + i * spread, 30.3, 2.6);
    litter += puff(26 + i * spread, 29.6, '#d8c6a8', 0.44 + i * 0.12, 9);
  }
  // the flyer is drawn over the props he is wrecking, never hidden behind them
  return `${frame(theme, accent)}
    ${litter}
    ${props}
    <g class="ls-run">${hero()}</g>
    ${sparks(30, 26, accent, 6)}
    ${last ? `<path class="ls-shock" d="M12 30 H40" stroke="${accent}" stroke-width="1.6" stroke-linecap="round"/>` : ''}
    <path class="ls-trail" d="M6 24 H20" stroke="${accent}" stroke-width="1" stroke-linecap="round" opacity="0.5"/>`;
}

function flight(theme, accent, { ticks = 2, high = true } = {}) {
  const t = T[theme];
  return `${frame(theme, accent)}
    <path d="M2 26 H10 V20 H15 V24 H21 V17 H27 V23 H33 V19 H40 V26 H46" fill="${t.floor}" opacity="0.9"/>
    <path class="ls-dash" d="M6 22 Q20 ${high ? 8 : 12} 40 20" stroke="${accent}" stroke-width="1" fill="none" stroke-dasharray="2 2.4" opacity="0.75"/>
    <g class="ls-fly">${hero()}</g>
    ${ticks > 1 ? `<text x="4" y="8" fill="${accent}" font-size="4.6" font-weight="700" opacity="0.8">${ticks} km</text>` : ''}
    ${sparks(40, 20, accent, 3)}`;
}

function combo(theme, accent, { hits = 3 } = {}) {
  let props = '';
  let litter = '';
  for (let i = 0; i < hits; i += 1) {
    props += crate(22 + i * 7, 30, accent, 0.3 + i * 0.45);
    litter += groundShadow(22 + i * 7, 30.3, 2.4);
  }
  return `${frame(theme, accent)}
    ${litter}
    ${props}
    <g class="ls-run">${hero()}</g>
    ${pipRow(20, 7, hits, accent)}
    <text class="ls-mult" x="34" y="9" fill="${accent}" font-size="6" font-weight="800">x${hits}</text>`;
}

function impact(theme, accent, { meteor = false } = {}) {
  return `${frame(theme, accent)}
    <rect x="30" y="12" width="9" height="18" rx="1" fill="${T[theme].floor}" stroke="#3a4b5d" stroke-width="0.6"/>
    <path class="ls-crack" d="M34 14 L32 20 L35 24 L33 30" stroke="#8ea3b8" stroke-width="0.8" fill="none"/>
    <circle class="ls-flash" cx="30" cy="24" r="5" fill="${accent}"/>
    ${puff(30, 29.4, '#d8c6a8', 0.34, 14)}
    ${sparks(30, 24, accent, 7)}
    ${meteor
      ? `<circle class="ls-meteor" cx="12" cy="2" r="2.6" fill="#ff8a3d"/><path class="ls-meteor" d="M12 2 L20 12" stroke="#ffb02e" stroke-width="1.2" stroke-linecap="round" opacity="0.7"/>`
      : `<g class="ls-fly">${hero()}</g>`}
    <path class="ls-shock-ring" d="M30 24 m-4 0 a4 4 0 1 1 8 0 a4 4 0 1 1 -8 0" fill="none" stroke="${accent}" stroke-width="1.2"/>`;
}

function traffic(theme, accent, { cars = 2, graveyard = false } = {}) {
  let props = '';
  let litter = '';
  for (let i = 0; i < cars; i += 1) {
    props += car(24 + i * 8, 30, graveyard ? '#7d8794' : (i % 2 ? '#e2644a' : '#4a8ce2'), 0.4 + i * 0.4);
    litter += groundShadow(24 + i * 8, 30.3, 5.4);
  }
  return `${frame(theme, accent)}
    ${litter}
    ${props}
    <g class="ls-run">${hero()}</g>
    ${graveyard ? `<path d="M20 26 V21 H22 V26 Z M36 26 V22 H38 V26Z" fill="#5b6672"/>` : ''}
    <path class="ls-trail" d="M4 26 H18" stroke="${accent}" stroke-width="1" stroke-linecap="round" opacity="0.45"/>`;
}

function billboard(theme, accent, { boards = 1 } = {}) {
  let props = '';
  let litter = '';
  for (let i = 0; i < boards; i += 1) {
    props += board(28 + i * 9, 30, accent, 0.5 + i * 0.3);
    litter += groundShadow(28 + i * 9, 30.3, 2.2);
  }
  return `${frame(theme, accent)}
    ${litter}
    ${props}
    <g class="ls-run">${hero()}</g>
    ${sparks(28, 24, accent, 4)}`;
}

function chopper(theme, accent, { two = false } = {}) {
  return `${frame(theme, accent)}
    ${heli(two ? 30 : 30, two ? 16 : 14, accent, 0.5)}
    ${two ? heli(38, 8, accent, 0.9) : ''}
    <g class="ls-rise">${hero()}</g>
    ${sparks(30, 12, accent, 5)}
    <path class="ls-trail" d="M12 28 Q20 18 29 15" stroke="${accent}" stroke-width="1" fill="none" opacity="0.4"/>`;
}

function crowd(theme, accent, { people = 3 } = {}) {
  let props = '';
  let litter = '';
  for (let i = 0; i < people; i += 1) {
    props += bystander(24 + i * 7, 30, i % 2 ? '#7fe3a8' : '#5ec8ff', 0.4 + i * 0.3);
    litter += groundShadow(24 + i * 7, 30.3, 1.9);
  }
  return `${frame(theme, accent)}
    ${litter}
    ${props}
    <g class="ls-run">${hero()}</g>
    <path class="ls-trail" d="M6 26 H18" stroke="${accent}" stroke-width="1" stroke-linecap="round" opacity="0.45"/>`;
}

function cash(theme, accent) {
  return `${frame(theme, accent)}
    <rect x="21" y="6.4" width="21" height="13" rx="1.8" fill="#12202c" stroke="${accent}" stroke-width="0.7"/>
    <text x="23" y="15.8" fill="${accent}" font-size="7" font-weight="800">1.0M</text>
    <text x="23" y="18.8" fill="${accent}" font-size="2.6" font-weight="700" opacity="0.7">OUCH BUCKS</text>
    <g class="ls-coin"><circle cx="14" cy="11" r="2.2" fill="#ffd166" stroke="#b98a1f" stroke-width="0.5"/></g>
    <g class="ls-coin ls-coin-2"><circle cx="18" cy="6.4" r="1.7" fill="#ffd166" stroke="#b98a1f" stroke-width="0.5"/></g>
    <g class="ls-coin ls-coin-3"><circle cx="11" cy="5.4" r="1.4" fill="#ffd166" stroke="#b98a1f" stroke-width="0.5"/></g>
    <g class="ls-run">${hero()}</g>`;
}

function speed(theme, accent, { lines = 3, fast = false } = {}) {
  let streaks = '';
  for (let i = 0; i < lines; i += 1) {
    streaks += `<path class="ls-streak" d="M2 ${14 + i * 4} H${10 + i * 2}" stroke="${accent}" stroke-width="1.1" stroke-linecap="round"
      style="--d:${(0.1 * i).toFixed(2)}s;--s:${fast ? 1.3 : 1}"/>`;
  }
  return `${frame(theme, accent)}
    ${streaks}
    <path class="ls-dash" d="M6 26 Q24 12 42 24" stroke="${accent}" stroke-width="1" fill="none" opacity="0.5" stroke-dasharray="1.6 2.4"/>
    <g class="ls-fly-fast">${hero()}</g>
    <path d="M33 7 a6 6 0 0 1 6 6" fill="none" stroke="${accent}" stroke-width="1.4" stroke-linecap="round"/>`;
}

function height(theme, accent, { tall = false } = {}) {
  const top = tall ? 8 : 14;
  return `${frame(theme, accent)}
    <path d="M40 30 V${top}" stroke="${accent}" stroke-width="0.8" stroke-dasharray="1.4 1.6"/>
    <path d="M38 ${top} H42" stroke="${accent}" stroke-width="1.2"/>
    <text x="35" y="${top + 5}" fill="${accent}" font-size="3.6" font-weight="700" transform="rotate(-90 35 ${top + 5})" opacity="0.8">${tall ? '30 m' : '24 m'}</text>
    <g class="ls-hop">${hero()}</g>
    ${tall ? `<circle class="ls-twinkle" cx="10" cy="7" r="0.9" fill="#fff"/><circle class="ls-twinkle ls-t2" cx="20" cy="4" r="0.7" fill="#fff"/><circle class="ls-twinkle ls-t3" cx="30" cy="6" r="0.6" fill="#fff"/>` : ''}
    <path class="ls-trail" d="M8 30 Q16 22 22 ${top + 8}" stroke="${accent}" stroke-width="1" fill="none" opacity="0.45"/>`;
}

function airtime(theme, accent) {
  return `${frame(theme, accent)}
    <g transform="translate(23 16)">
      <circle r="8" fill="none" stroke="${accent}" stroke-width="0.8" opacity="0.5"/>
      <circle class="ls-clock" cx="0" cy="0" r="8" fill="none" stroke="${accent}" stroke-width="1.6"
        stroke-dasharray="12 40" transform="rotate(-90)"/>
    </g>
    <g class="ls-float">${hero()}</g>
    <path class="ls-ripple" d="M12 30 H34" stroke="${accent}" stroke-width="1" stroke-linecap="round" opacity="0.5"/>`;
}

function spin(theme, accent, { fast = false } = {}) {
  return `${frame(theme, accent)}
    <g class="ls-spin-scene"><g transform="translate(23 18)"><circle r="9" fill="none" stroke="${accent}" stroke-width="0.7" stroke-dasharray="2 3"/>${hero()}</g></g>
    <path class="ls-arc" d="M10 26 a14 10 0 0 1 26 -6" fill="none" stroke="${accent}" stroke-width="1.2" stroke-linecap="round"/>
    ${fast ? `<path class="ls-arc" d="M10 20 a14 10 0 0 1 26 4" fill="none" stroke="${accent}" stroke-width="1" stroke-linecap="round" opacity="0.6"/>` : ''}
    <path d="M0 30 H46" stroke="${T[theme].ground}" stroke-width="1.2"/>`;
}

function wreckRun(theme, accent, { count = 4 } = {}) {
  let props = '';
  let litter = '';
  for (let i = 0; i < count; i += 1) {
    props += crate(22 + i * 6, 30, accent, 0.3 + i * 0.26);
    litter += groundShadow(22 + i * 6, 30.3, 2.3);
  }
  return `${frame(theme, accent)}
    ${litter}
    ${props}
    <g class="ls-run-2">${sparks(26, 26, accent, 6)}</g>
    <g class="ls-roll">${hero()}</g>
    <text x="4" y="8" fill="${accent}" font-size="4" font-weight="800">${count}</text>`;
}

function mix(theme, accent, { kinds = 3 } = {}) {
  // every kind of thing the street can offer, one after another: the more the
  // card asks for, the more the lane holds
  const items = [
    crate(18, 30, accent, 0.2),
    car(24, 30, '#4a8ce2', 0.2),
    board(30, 30, accent, 0.2),
    bystander(35, 30, '#7fe3a8', 0.2),
    barrel(40, 30, accent, 0.2),
  ].slice(0, Math.max(3, Math.min(5, kinds))).join('');
  const litter = [18, 24, 30, 35, 40].slice(0, Math.max(3, Math.min(5, kinds)))
    .map((x) => groundShadow(x, 30.3, x === 24 ? 4.6 : 2.2)).join('');
  return `${frame(theme, accent)}
    ${litter}
    ${items}
    <g class="ls-run">${hero()}</g>
    ${pipRow(20, 6, Math.max(3, Math.min(5, kinds)), accent)}`;
}

function zigzag(theme, accent) {
  return `${frame(theme, accent)}
    ${crate(22, 24, accent, 0.4)}
    ${board(34, 30, accent, 0.9)}
    <path class="ls-zig" d="M8 26 L20 22 L32 26 L40 20" fill="none" stroke="${accent}" stroke-width="1.2" stroke-linecap="round"/>
    <g class="ls-hero-zig">${hero()}</g>
    ${pipRow(22, 7, 4, accent)}`;
}

function sequence(theme, accent) {
  return `${frame(theme, accent)}
    ${bystander(20, 30, '#7fe3a8', 0.5)}
    ${heli(32, 12, accent, 1.0)}
    <g class="ls-fly">${hero()}</g>
    <path class="ls-trail" d="M8 26 L16 24" stroke="${accent}" stroke-width="1" opacity="0.5" stroke-linecap="round"/>
    <path class="ls-trail" d="M24 20 L30 14" stroke="${accent}" stroke-width="1" opacity="0.5" stroke-linecap="round"/>`;
}

function convoy(theme, accent) {
  let props = '';
  let litter = '';
  for (let i = 0; i < 3; i += 1) {
    props += car(22 + i * 7, 30, ['#e2644a', '#4a8ce2', '#7fe3a8'][i], 0.35 + i * 0.28);
    litter += groundShadow(22 + i * 7, 30.3, 5);
  }
  return `${frame(theme, accent)}
    ${litter}
    ${props}
    <g class="ls-run">${hero()}</g>
    <path class="ls-trail" d="M4 28 H18" stroke="${accent}" stroke-width="1" opacity="0.5" stroke-linecap="round"/>`;
}

function grit(theme, accent) {
  let props = '';
  for (let i = 0; i < 7; i += 1) {
    props += `<rect class="ls-grit" x="${8 + i * 5}" y="${26 - (i % 2) * 3}" width="3" height="3" rx="0.5" fill="${accent}" opacity="0.55" style="--d:${(0.16 * i).toFixed(2)}s"/>`;
  }
  return `${frame(theme, accent)}
    ${props}
    <g class="ls-fly">${hero()}</g>
    <path d="M0 30 H46" stroke="${T[theme].ground}" stroke-width="1.2"/>`;
}

/* ------------------------------------------------- the water park scenes */

function splash(theme, accent) {
  const t = T[theme];
  return `${frame(theme, accent)}
    <rect x="0" y="24" width="46" height="12" fill="${t.floor}"/>
    <path class="ls-wave" d="M0 25 q4 -2 8 0 t8 0 t8 0 t8 0 t8 0 t8 0" stroke="#4fd6ff" stroke-width="0.9" fill="none" opacity="0.7"/>
    <g class="ls-fall">${hero()}</g>
    ${sparks(24, 25, '#9fe8ff', 7)}
    <path class="ls-shock-ring" d="M24 25 m-5 0 a5 2.4 0 1 1 10 0 a5 2.4 0 1 1 -10 0" fill="none" stroke="#9fe8ff" stroke-width="1.1"/>`;
}

function slideChain(theme, accent) {
  // two flumes joined end to end: the run a single launch has to chain
  return `${frame(theme, accent)}
    <path d="M2 9 H9 C14 9 14 15 19 15" fill="none" stroke="${accent}" stroke-width="2" stroke-linecap="round" opacity="0.9"/>
    <path d="M2 9 H9 C14 9 14 15 19 15" fill="none" stroke="#0a1a22" stroke-width="0.55" opacity="0.45"/>
    <path d="M19 15 C24 15 24 23 30 23 H42" fill="none" stroke="${accent}" stroke-width="2" stroke-linecap="round" opacity="0.9"/>
    <path d="M19 15 C24 15 24 23 30 23 H42" fill="none" stroke="#0a1a22" stroke-width="0.55" opacity="0.45"/>
    <circle cx="19" cy="15" r="1.5" fill="#0c2230" stroke="${accent}" stroke-width="0.5"/>
    <g class="ls-slide-run">${hero()}</g>
    <path class="ls-splash" d="M34 25 q4 -4 8 0" fill="none" stroke="#9fe8ff" stroke-width="1.2"/>
    <text x="3" y="31" fill="${accent}" font-size="4" font-weight="800">x2</text>`;
}

function slide(theme, accent, { loops = 1 } = {}) {
  return `${frame(theme, accent)}
    <path d="M6 8 H16 C22 8 22 16 28 16 H34 C40 16 40 24 44 24" fill="none" stroke="${accent}" stroke-width="2" stroke-linecap="round" opacity="0.85"/>
    <path d="M6 8 H16 C22 8 22 16 28 16 H34 C40 16 40 24 44 24" fill="none" stroke="#0a1a22" stroke-width="0.6" opacity="0.5"/>
    <g class="ls-slide-run">${hero()}</g>
    ${loops > 1 ? `<text x="4" y="30" fill="${accent}" font-size="4" font-weight="800">x${loops}</text>` : ''}
    <path class="ls-splash" d="M38 26 q4 -4 8 0" fill="none" stroke="#9fe8ff" stroke-width="1.2" stroke-linecap="round"/>`;
}

function river(theme, accent, { variant = 'buoys' } = {}) {
  if (variant === 'rapids') {
    return `${frame(theme, accent)}
      <path class="ls-river" d="M0 20 q3 -5 6 0 t6 0 t6 0 t6 0 t6 0 t6 0 t6 0 t6 0" fill="none" stroke="#4fd6ff" stroke-width="2.4" stroke-linecap="round" opacity="0.75"/>
      <path class="ls-river ls-river-2" d="M0 26 q3 5 6 0 t6 0 t6 0 t6 0 t6 0 t6 0 t6 0 t6 0" fill="none" stroke="#2fa6cf" stroke-width="1.6" stroke-linecap="round" opacity="0.6"/>
      <path d="M16 24 l3 -3 l3 3 Z M32 27 l3 -3 l3 3 Z" fill="#6f8898"/>
      <g class="ls-drift">${hero()}</g>`;
  }
  if (variant === 'long') {
    return `${frame(theme, accent)}
      <path class="ls-river" d="M0 23 q6 4 12 0 t12 0 t12 0 t12 0" fill="none" stroke="#4fd6ff" stroke-width="2" stroke-linecap="round" opacity="0.7"/>
      <circle class="ls-buoy" cx="16" cy="21" r="1.6" fill="none" stroke="${accent}" stroke-width="1"/>
      <circle class="ls-buoy ls-b2" cx="28" cy="18" r="1.6" fill="none" stroke="${accent}" stroke-width="1"/>
      <circle class="ls-buoy ls-b3" cx="38" cy="21" r="1.6" fill="none" stroke="${accent}" stroke-width="1"/>
      <g class="ls-float-drift">${hero()}</g>`;
  }
  return `${frame(theme, accent)}
    <path class="ls-river" d="M0 22 q6 4 12 0 t12 0 t12 0 t12 0" fill="none" stroke="#4fd6ff" stroke-width="2" stroke-linecap="round" opacity="0.7"/>
    <path class="ls-river ls-river-2" d="M0 28 q6 4 12 0 t12 0 t12 0 t12 0" fill="none" stroke="#2fa6cf" stroke-width="1.4" stroke-linecap="round" opacity="0.6"/>
    <g class="ls-float-drift">${hero()}</g>
    <circle class="ls-buoy" cx="34" cy="20" r="2" fill="none" stroke="${accent}" stroke-width="1.2"/>`;
}

function bucket(theme, accent, { twice = false } = {}) {
  return `${frame(theme, accent)}
    <g class="ls-bucket" transform="translate(23 8)">
      <path d="M-5 0 H5 L3.4 5 H-3.4 Z" fill="#3f6f7d" stroke="${accent}" stroke-width="0.6"/>
    </g>
    <g class="ls-water-fall"><path d="M21 14 q2 6 0 10" stroke="#9fe8ff" stroke-width="2.6" stroke-linecap="round" opacity="0.85"/></g>
    <g class="ls-soak">${hero()}</g>
    <path class="ls-splash" d="M14 26 q5 -4 10 0" fill="none" stroke="#9fe8ff" stroke-width="1.2"/>
    ${twice ? `<text x="36" y="10" fill="${accent}" font-size="4" font-weight="800">x2</text>` : ''}`;
}

function bowl(theme, accent, { twice = false } = {}) {
  return `${frame(theme, accent)}
    <g transform="translate(${twice ? 18 : 24} 20)">
      <ellipse rx="8" ry="5.4" fill="none" stroke="${accent}" stroke-width="1.3" opacity="0.75"/>
      <ellipse rx="4.4" ry="2.9" fill="none" stroke="#9fe8ff" stroke-width="0.9" opacity="0.7"/>
      <ellipse class="ls-vortex" rx="2.4" ry="1.5" fill="none" stroke="#9fe8ff" stroke-width="1" stroke-dasharray="2.2 2.2"/>
    </g>
    ${twice ? `<g transform="translate(36 22)"><ellipse rx="6" ry="4" fill="none" stroke="${accent}" stroke-width="1.1" opacity="0.7"/><ellipse rx="3" ry="2" fill="none" stroke="#9fe8ff" stroke-width="0.8" opacity="0.6"/></g>` : ''}
    <g class="ls-swirl">${hero()}</g>
    ${twice ? `<text x="6" y="10" fill="${accent}" font-size="4" font-weight="800">x2</text>` : ''}`;
}

function vent(theme, accent, { jets = 2 } = {}) {
  let out = '';
  for (let i = 0; i < jets; i += 1) {
    const x = 12 + i * 9;
    out += `<g class="ls-jet" style="--d:${(0.45 * i).toFixed(2)}s">
      <path d="M${x} 30 L${x} ${19 + (i % 2) * 2}" stroke="#9fe8ff" stroke-width="2" stroke-linecap="round" opacity="0.7"/>
      <circle cx="${x}" cy="30" r="1.6" fill="#2f6d7e"/></g>`;
  }
  return `${frame(theme, accent)}
    <rect x="0" y="29" width="46" height="7" fill="${T[theme].floor}"/>
    ${out}
    <g class="ls-lift">${hero()}</g>
    <text x="4" y="10" fill="${accent}" font-size="4" font-weight="800">${jets}</text>`;
}

function swimPool(theme, accent, { pools = 2 } = {}) {
  let out = '';
  for (let i = 0; i < pools; i += 1) {
    out += `<ellipse class="ls-pool" cx="${14 + i * 14}" cy="${27 - i * 2}" rx="7" ry="2.6" fill="#1b6f8c" stroke="${accent}" stroke-width="0.7" opacity="0.9" style="--d:${(0.4 * i).toFixed(1)}s"/>`;
  }
  return `${frame(theme, accent)}
    ${out}
    <g class="ls-hop-pools">${hero()}</g>
    <path class="ls-trail" d="M10 26 Q24 16 40 24" fill="none" stroke="${accent}" stroke-width="0.9" opacity="0.4" stroke-dasharray="1.4 2"/>`;
}

function flop(theme, accent) {
  return `${frame(theme, accent)}
    <rect x="0" y="25" width="46" height="11" fill="${T[theme].floor}"/>
    <g class="ls-fall">${hero()}</g>
    <path class="ls-shock-ring" d="M24 25 m-7 0 a7 3 0 1 1 14 0 a7 3 0 1 1 -14 0" fill="none" stroke="#ffd166" stroke-width="1.2"/>
    ${sparks(24, 25, '#9fe8ff', 8)}
    <text x="4" y="9" fill="${accent}" font-size="4" font-weight="800">50K</text>`;
}

/* --------------------------------------------------------- the scene map */

const SCENES = {
  // ---- street
  'first-blood': (t, a) => smash(t, a, { count: 1, spread: 8 }),
  'street-sweeper': (t, a) => smash(t, a, { count: 3 }),
  'demolition-day': (t, a) => smash(t, a, { count: 4, spread: 5, last: true }),
  'wrecking-crew': (t, a) => smash(t, a, { count: 5, spread: 4, last: true }),
  'long-shot': (t, a) => flight(t, a, { ticks: 1 }),
  'frequent-flyer': (t, a) => flight(t, a, { ticks: 2 }),
  'sky-miles': (t, a) => flight(t, a, { ticks: 3, high: false }),
  'combo-starter': (t, a) => combo(t, a, { hits: 2 }),
  'combo-master': (t, a) => combo(t, a, { hits: 3 }),
  'combo-legend': (t, a) => combo(t, a, { hits: 4 }),
  'combo-titan': (t, a) => combo(t, a, { hits: 5 }),
  'heavy-hitter': (t, a) => impact(t, a, {}),
  meteor: (t, a) => impact(t, a, { meteor: true }),
  'parking-problem': (t, a) => traffic(t, a, { cars: 2 }),
  'vehicle-graveyard': (t, a) => traffic(t, a, { cars: 3, graveyard: true }),
  'ad-blocked': (t, a) => billboard(t, a, { boards: 1 }),
  'billboard-baron': (t, a) => billboard(t, a, { boards: 2 }),
  'chopper-stopper': (t, a) => chopper(t, a, {}),
  'air-superiority': (t, a) => chopper(t, a, { two: true }),
  'crowd-surfer': (t, a) => crowd(t, a, { people: 3 }),
  'ouch-millionaire': (t, a) => cash(t, a),
  'speed-demon': (t, a) => speed(t, a, { lines: 2 }),
  'terminal-velocity': (t, a) => speed(t, a, { lines: 4, fast: true }),
  'high-rise': (t, a) => height(t, a, {}),
  stratosphere: (t, a) => height(t, a, { tall: true }),
  'hang-time': (t, a) => airtime(t, a),
  'tumble-dryer': (t, a) => spin(t, a, {}),
  'human-blender': (t, a) => spin(t, a, { fast: true }),
  'one-man-riot': (t, a) => wreckRun(t, a, { count: 4 }),
  'mix-master': (t, a) => mix(t, a, { kinds: 4 }),
  'full-spectrum': (t, a) => mix(t, a, { kinds: 5 }),
  switchback: (t, a) => zigzag(t, a),
  'sky-priority': (t, a) => sequence(t, a),
  convoy: (t, a) => convoy(t, a),
  'sign-language': (t, a) => billboard(t, a, { boards: 3 }),
  grit: (t, a) => grit(t, a),

  // ---- water park
  'first-dunk': (t, a) => splash(t, a),
  'park-flume': (t, a) => slide(t, a, { loops: 1 }),
  'park-river-rat': (t, a) => river(t, a, { variant: 'buoys' }),
  'park-pad': (t, a) => vent(t, a, { jets: 2 }),
  'park-distance': (t, a) => flight(t, a, { ticks: 1, high: false }),
  'park-bucket': (t, a) => bucket(t, a, {}),
  'park-bowl': (t, a) => bowl(t, a, {}),
  'park-flume-run': (t, a) => slide(t, a, { loops: 3 }),
  'park-river-guide': (t, a) => river(t, a, { variant: 'long' }),
  'park-combo': (t, a) => combo(t, a, { hits: 3 }),
  'park-airmail': (t, a) => vent(t, a, { jets: 3 }),
  'park-poolshark': (t, a) => swimPool(t, a, { pools: 3 }),
  'park-wreck': (t, a) => smash(t, a, { count: 4, last: true }),
  'park-impact': (t, a) => flop(t, a),
  'park-millionaire': (t, a) => cash(t, a),
  'park-poolcrawl': (t, a) => swimPool(t, a, { pools: 2 }),
  'park-soaked': (t, a) => bucket(t, a, { twice: true }),
  'park-slide-chain': (t, a) => slideChain(t, a),
  'park-rapids': (t, a) => river(t, a, { variant: 'rapids' }),
  'park-double-flush': (t, a) => bowl(t, a, { twice: true }),
  'park-updraft': (t, a) => vent(t, a, { jets: 4 }),
  'park-plunge': (t, a) => speed(t, a, { lines: 3, fast: true }),
  'park-high-diver': (t, a) => height(t, a, {}),
  'park-feather': (t, a) => airtime(t, a),
  'park-flip': (t, a) => spin(t, a, { fast: true }),
  'park-tour': (t, a) => mix(t, a, { kinds: 3 }),
  'park-demolition': (t, a) => smash(t, a, { count: 5, spread: 4, last: true }),
};

/**
 * The stage for one legendary challenge: its scene, its accents, and the little
 * tier tag that tells the eye which shelf this one stands on.
 */
export function legendStage(id, { difficulty = 'common', level = 'downtown' } = {}) {
  const theme = level === 'waterpark' || level === 'park' ? 'park' : 'street';
  const accent = ACCENT[difficulty] || ACCENT.common;
  const scene = SCENES[id] || SCENES['first-blood'];
  // the light in the sky lives in CSS, not in a shape: one soft corner wash of
  // the tier's colour behind the art, so nothing has a hard edge to give away
  return `<div class="mission-stage" data-art="${id}" aria-hidden="true" style="--accent:${accent};--accent-soft:${accent}38">
    <svg viewBox="0 3 46 33" preserveAspectRatio="xMidYMid slice" style="--accent:${accent}">${scene(theme, accent)}</svg>
  </div>`;
}
