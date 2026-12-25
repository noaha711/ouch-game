// OUCH BUCKS — the money itself.
//
// OUCH BUCKS are printed paper: an illustrated note for every denomination,
// drawn from one template so the whole currency reads as one family. The
// template follows the way real notes are built — an engraved frame, a
// guilloche security pattern, a portrait medallion, the denomination in the
// corners and once large, a serial number, a seal and a seal of paper colour
// that changes with the value.
//
// The portrait is OUCH's own: a crash-test head in a bandage, drawn in fine
// lines like an engraved bust. Nothing here copies a real country's note, a
// real portrait or a real seal.
//
// Every piece of money art in the game comes from this file, so a price, a
// reward and a purchase are drawn the same way, at any size.

// One currency, one colour: every note is green, the way a pocket full of real
// money is. The family separates its values by depth instead of by hue — the
// thousand is the deepest forest green, the one is the palest mint — so a fan of
// notes reads as one currency at a glance and still tells you which bill is on
// top. Gold is the only other colour, and only in the small places: the seal,
// the corner diamonds and the rule under the bank name.
//
// Every note keeps the same roles: pale field, paper tint, deep ink, a lighter
// green for the engraving, and the gold.
export const NOTES = [
  { value: 1000, label: '1000', word: 'ONE THOUSAND', paper: '#7fae8c', field: '#a9cfb6', ink: '#0a2f1f', accent: '#2a6b47', seal: '#123f2a', gold: '#c9a227' },
  { value: 500, label: '500', word: 'FIVE HUNDRED', paper: '#86b394', field: '#aed3ba', ink: '#0c3423', accent: '#2e7550', seal: '#154631', gold: '#c9a227' },
  { value: 100, label: '100', word: 'ONE HUNDRED', paper: '#8db99b', field: '#b4d7c0', ink: '#0e3a26', accent: '#317d54', seal: '#1a4f36', gold: '#c9a227' },
  { value: 50, label: '50', word: 'FIFTY', paper: '#94bfa2', field: '#badcc5', ink: '#10402a', accent: '#35855a', seal: '#1d573b', gold: '#c9a227' },
  { value: 20, label: '20', word: 'TWENTY', paper: '#9bc5a8', field: '#c0e0ca', ink: '#12452e', accent: '#3a8c60', seal: '#205e40', gold: '#c9a227' },
  { value: 10, label: '10', word: 'TEN', paper: '#a2cbae', field: '#c6e4d0', ink: '#144a32', accent: '#3f9366', seal: '#236545', gold: '#c9a227' },
  { value: 5, label: '5', word: 'FIVE', paper: '#a9d0b5', field: '#cce8d6', ink: '#164f36', accent: '#449a6c', seal: '#266c4a', gold: '#c9a227' },
  { value: 1, label: '1', word: 'ONE', paper: '#b0d5bb', field: '#d2ecdb', ink: '#18543a', accent: '#49a072', seal: '#297350', gold: '#c9a227' },
];

const BY_VALUE = new Map(NOTES.map((note) => [note.value, note]));

/** The note for an exact denomination, or null. */
export function noteFor(value) {
  return BY_VALUE.get(Number(value)) || null;
}

/** The biggest bill an amount is worth: the one the wallet glyph shows. */
export function topNote(amount) {
  const total = Math.max(0, Math.round(Number(amount) || 0));
  return NOTES.find((note) => total >= note.value) || NOTES[NOTES.length - 1];
}

/**
 * An illustrative fan for an amount: the headline bill, then one of each size
 * below it, down the denominations. A greedy stack of hundreds would be exact
 * but would tell you nothing about the money; this reads as a spread of bills,
 * and the number printed beside it is always the exact amount.
 */
export function fanNotes(amount, cap = 4) {
  const total = Math.max(0, Math.round(Number(amount) || 0));
  const head = topNote(total);
  // a bigger amount is visibly more of the same big bill: two hundreds read as
  // "thousands", three as "tens of thousands", before the number is read
  const reps = total >= 100000 ? 3 : total >= 1000 ? 2 : 1;
  const out = Array.from({ length: Math.min(cap, reps) }, () => head);
  let left = total - head.value * out.length;
  for (const note of NOTES) {
    if (out.length >= cap) break;
    if (note.value >= head.value) continue;
    if (left >= note.value) {
      out.push(note);
      left -= note.value;
    }
  }
  return out;
}

/** CSS custom properties for one note, for the small CSS fallback glyph. */
export function noteVars(note) {
  return `--paper:${note.paper};--edge:${note.ink};--ink:${note.ink};--rim:${note.field};--gold:${note.gold || '#c9a227'};--den:'${note.label}'`;
}

/* ---------------------------------------------------------------- the art */

let artId = 0;

/** A fine engraved wave across the note, the way a security tint is printed. */
function wave(y0, amp, freq, phase) {
  let d = `M0 ${(y0 + Math.sin(phase) * amp).toFixed(2)}`;
  for (let x = 6; x <= 180; x += 6) {
    const y = y0 + Math.sin((x / 180) * Math.PI * freq + phase) * amp;
    d += `L${x} ${y.toFixed(2)}`;
  }
  return d;
}

/** Short radial ticks, the hatching that rings a portrait window. */
function ticks(cx, cy, r, count, len, ink) {
  let d = '';
  for (let i = 0; i < count; i += 1) {
    const a = (i / count) * Math.PI * 2;
    const x1 = cx + Math.cos(a) * r;
    const y1 = cy + Math.sin(a) * r;
    const x2 = cx + Math.cos(a) * (r + len);
    const y2 = cy + Math.sin(a) * (r + len);
    d += `M${x1.toFixed(1)} ${y1.toFixed(1)}L${x2.toFixed(1)} ${y2.toFixed(1)}`;
  }
  return `<path d="${d}" stroke="${ink}" stroke-width="0.8" opacity=".5" />`;
}

/** The corner ornament: three nested arcs and a gold diamond, struck in the corner. */
function corner(ink, gold, x, y, sx, sy) {
  return `<g transform="translate(${x} ${y}) scale(${sx} ${sy})" fill="none" stroke="${ink}" stroke-width="1.1" opacity=".65">
    <path d="M0 14a14 14 0 0 1 14-14" />
    <path d="M0 21a21 21 0 0 1 21-21" stroke-width=".7" />
    <path d="M4 10a6 6 0 0 1 6-6" stroke-width=".7" />
    <path d="M8 8l3-3 3 3-3 3z" fill="${gold || ink}" stroke="none" opacity=".9" />
  </g>`;
}

/**
 * One printed note, as SVG. Three colour roles plus a pale field: the paper
 * tint, the deep ink of the engraving, the accent of the tints and the seal.
 * The amount is printed large, the word under it, and a serial and seal carry
 * the rest of the security look.
 */
/**
 * @param note  one entry of NOTES
 * @param mode  'full'  the whole printed note, for a card or a fan
 *              'chip'  a simplified note that still reads at 18 px
 *              'plain' the paper, tint and frame only, for a bill behind one
 */
export function noteSvg(note, mode = 'full') {
  const n = note || NOTES[2];
  const { paper, field, ink, accent, seal, label, word } = n;
  const gold = n.gold || '#c9a227';
  const chip = mode === 'chip';
  const plain = mode === 'plain';
  // four digits need a narrower face so the amount stays inside the frame and
  // clear of the portrait window
  const big = label.length >= 4 ? 34 : 46;
  // four digits are fitted to the panel; shorter amounts sit at their own width
  const numW = label.length >= 4 ? 78 : 0;
  const fit = numW ? ` textLength="${numW}" lengthAdjust="spacingAndGlyphs"` : '';
  artId += 1;
  const id = `ob${artId}`;

  // the engraved tint: soft waves across the paper, then a rosette of ellipses
  let tint = '';
  for (let i = 0; i < 7; i += 1) {
    tint += `<path d="${wave(14 + i * 15, 3.2, 2.6, i * 0.9)}" stroke="${accent}" stroke-width=".75" fill="none" opacity=".26" />`;
    tint += `<path d="${wave(20 + i * 15, 2.4, 3.4, i * 1.3 + 1.6)}" stroke="${accent}" stroke-width=".55" fill="none" opacity=".2" />`;
  }
  let rosette = '';
  for (let i = 0; i < 9; i += 1) {
    rosette += `<ellipse cx="96" cy="62" rx="${74 - i * 5}" ry="${18 + i * 3.2}" transform="rotate(${i * 10} 96 62)" />`;
  }

  return `<svg class="note-art" viewBox="0 0 180 120" preserveAspectRatio="none" aria-hidden="true" focusable="false">
  <defs>
    <linearGradient id="${id}p" x1="0" y1="0" x2=".35" y2="1">
      <stop offset="0" stop-color="${field}" />
      <stop offset=".32" stop-color="${paper}" />
      <stop offset="1" stop-color="${paper}" />
    </linearGradient>
    <radialGradient id="${id}v" cx=".5" cy=".5" r=".62">
      <stop offset=".55" stop-color="#fff" stop-opacity=".85" />
      <stop offset="1" stop-color="#fff" stop-opacity="0" />
    </radialGradient>
    <!-- the guilloche band: the fine interlocking wave a security printer runs
         along the top and bottom of the frame -->
    <pattern id="${id}g" width="12" height="7" patternUnits="userSpaceOnUse">
      <path d="M0 7Q3 0 6 7T12 7" fill="none" stroke="${accent}" stroke-width=".55" opacity=".7" />
      <path d="M0 7Q3 3 6 7T12 7" fill="none" stroke="${gold}" stroke-width=".35" opacity=".45" />
    </pattern>
  </defs>
  <rect width="180" height="120" fill="${chip ? paper : `url(#${id}p)`}" />
  <g clip-path="none"${chip ? ' style="display:none"' : ''} fill="none" stroke="${accent}" stroke-width=".7" opacity=".3">${rosette}</g>
  <g>${tint}</g>
  <!-- the watermark: the bank's own name, printed into the paper -->
  <text x="90" y="72" text-anchor="middle" font-family="ui-sans-serif, system-ui, Arial, sans-serif" font-size="30" font-weight="900" letter-spacing="5" fill="${ink}" opacity=".055" transform="rotate(-6 90 60)">OUCH</text>

  <!-- the frame: a heavy line, a hairline, and a microtext band between them -->
  <rect x="4.5" y="4.5" width="171" height="111" rx="4" fill="none" stroke="${ink}" stroke-width="3" />
  <rect x="10.5" y="10.5" width="159" height="99" rx="2.5" fill="none" stroke="${ink}" stroke-width="1.4" />
  <rect x="14" y="14" width="152" height="92" rx="2" fill="none" stroke="${accent}" stroke-width=".9" stroke-dasharray="1 1.6" opacity=".75" />

  ${corner(ink, gold, 18, 18, 1, 1)}
  ${corner(ink, gold, 162, 18, -1, 1)}
  ${corner(ink, gold, 18, 102, 1, -1)}
  ${corner(ink, gold, 162, 102, -1, -1)}

  <!-- the guilloche bands, top and bottom, inside the frame -->
  <g${chip ? ' style="display:none"' : ''}>
    <rect x="14" y="14" width="152" height="6.5" fill="url(#${id}g)" opacity=".8" />
    <rect x="14" y="99.5" width="152" height="6.5" fill="url(#${id}g)" opacity=".8" />
  </g>

  <!-- the portrait window: printed oval, hatched ring, and OUCH's own bust.
       The chip has no room for it, so there the amount takes the whole note. -->
  <g${chip ? ' style="display:none"' : ''}>
    <ellipse cx="48" cy="60" rx="33" ry="36" fill="url(#${id}v)" />
    <ellipse cx="48" cy="60" rx="33" ry="36" fill="none" stroke="${ink}" stroke-width="2.2" />
    <ellipse cx="48" cy="60" rx="28.5" ry="31.5" fill="none" stroke="${accent}" stroke-width="1" />
    ${ticks(48, 60, 31.5, 34, 3.4, accent)}
    <!-- the bust: a crash-test head, drawn as a sloped silhouette so it reads at
         any size. Neck and shoulders give it weight; the bandage is the mark. -->
    <g stroke="${ink}" stroke-linejoin="round">
      <path d="M30 92c3-9 10-13 18-13s15 4 18 13z" fill="${ink}" fill-opacity=".22" stroke-width="1.4" />
      <path d="M43 76h10v8h-10z" fill="${ink}" fill-opacity=".3" stroke-width="1.2" />
      <ellipse cx="48" cy="61" rx="16.5" ry="17.5" fill="${field}" stroke-width="2.4" />
      <path d="M31.8 58c-2.6 1-2.6 5.6 0 6.6" fill="none" stroke-width="1.5" />
      <path d="M64.2 58c2.6 1 2.6 5.6 0 6.6" fill="none" stroke-width="1.5" />
      <ellipse cx="42.6" cy="63" rx="2" ry="2.5" fill="${ink}" stroke="none" />
      <ellipse cx="53.4" cy="63" rx="2" ry="2.5" fill="${ink}" stroke="none" />
      <path d="M44.5 70.4h7" fill="none" stroke-width="1.8" stroke-linecap="round" />
    </g>
    <!-- the bandage, tied across the brow at an angle, with its woven threads -->
    <g transform="rotate(-19 48 54)">
      <rect x="27" y="50" width="42" height="8.6" rx="4.3" fill="#ffffff" fill-opacity=".95" stroke="${ink}" stroke-width="1.3" />
      <path d="M31 51.4l1.4 6M35.4 51l1.4 6M39.8 50.8l1.4 6M44.2 50.6l1.4 6M48.6 50.6l1.4 6M53 50.8l1.4 6M57.4 51l1.4 6M61.8 51.4l1.4 6" stroke="${ink}" stroke-width=".6" opacity=".5" />
    </g>
    <!-- the plaster on the cheek, the small mark that says OUCH -->
    <g transform="rotate(-16 60 68)">
      <rect x="56.5" y="66.4" width="7" height="3.2" rx="1" fill="#ffffff" fill-opacity=".95" stroke="${ink}" stroke-width=".85" />
      <rect x="58.4" y="64.5" width="3.2" height="7" rx="1" fill="#ffffff" fill-opacity=".95" stroke="${ink}" stroke-width=".85" />
    </g>
    <g transform="rotate(18 60 73)">
      <rect x="55.5" y="69.6" width="9" height="3.4" rx="1" fill="#ffffff" fill-opacity=".92" stroke="${ink}" stroke-width=".9" />
      <rect x="58.3" y="66.8" width="3.4" height="9" rx="1" fill="#ffffff" fill-opacity=".92" stroke="${ink}" stroke-width=".9" />
    </g>
  </g>

  ${plain ? '' : chip ? `
  <!-- The small glyph sits beside a printed figure, so it prints no figure of
       its own. It carries the one mark that still reads at 16 px: the crossed
       plasters from the note's portrait, drawn big, white and outlined on the
       paper. A word set this small would be a smudge; the X is a shape. -->
  <g transform="translate(90 58)">
    <g transform="rotate(-27)">
      <rect x="-24" y="-8" width="48" height="16" rx="8" fill="#ffffff" fill-opacity=".96" stroke="${ink}" stroke-width="2.2" />
      <path d="M-16 -5.4v10.8M-9 -5.4v10.8M-2 -5.4v10.8M5 -5.4v10.8M12 -5.4v10.8" stroke="${ink}" stroke-width="1.1" opacity=".38" />
    </g>
    <g transform="rotate(27)">
      <rect x="-24" y="-8" width="48" height="16" rx="8" fill="#ffffff" fill-opacity=".96" stroke="${ink}" stroke-width="2.2" />
      <path d="M-16 -5.4v10.8M-9 -5.4v10.8M-2 -5.4v10.8M5 -5.4v10.8M12 -5.4v10.8" stroke="${ink}" stroke-width="1.1" opacity=".38" />
    </g>
  </g>
  <path d="M56 88h68" stroke="${gold}" stroke-width="2" opacity=".75" />
  ` : `
  <!-- the printing on the right: bank name, the amount on its printed panel,
       the word under it, and the serial that every note carries -->
  <text x="127" y="30" text-anchor="middle" font-family="ui-sans-serif, system-ui, Arial, sans-serif" font-size="9" font-weight="900" letter-spacing="2.4" fill="${ink}">OUCH BUCKS</text>
  <path d="M96 33.5h62" stroke="${gold}" stroke-width="1.1" opacity=".8" />
  <rect x="82" y="40" width="90" height="56" rx="4" fill="#ffffff" fill-opacity=".55" stroke="${accent}" stroke-width=".9" stroke-opacity=".8" />
  <text x="127" y="78" text-anchor="middle"${fit} font-family="'Arial Narrow', 'Helvetica Neue', Arial, sans-serif" font-size="${big}" font-weight="900" fill="${accent}" opacity=".35" transform="translate(1.2 -1.2)">${label}</text>
  <text x="127" y="78" text-anchor="middle"${fit} font-family="'Arial Narrow', 'Helvetica Neue', Arial, sans-serif" font-size="${big}" font-weight="900" fill="${ink}">${label}</text>
  <text x="127" y="92" text-anchor="middle" font-family="ui-sans-serif, system-ui, Arial, sans-serif" font-size="6.6" font-weight="800" letter-spacing="1.6" fill="${ink}" opacity=".85">${word}</text>
  <text x="112" y="107" text-anchor="middle" font-family="ui-sans-serif, system-ui, Arial, sans-serif" font-size="5" font-weight="700" letter-spacing="1" fill="${seal}" opacity=".78">OUCH·No ${String(n.value).padStart(4, '0')}·A7</text>
  <text x="17.5" y="110" font-family="ui-sans-serif, system-ui, Arial, sans-serif" font-size="7.5" font-weight="900" fill="${ink}" opacity=".6">${label}</text>
  <g transform="translate(162 101)">
    <circle r="8.5" fill="none" stroke="${gold}" stroke-width="1.8" />
    <circle r="5.8" fill="none" stroke="${ink}" stroke-width=".8" stroke-dasharray="1.2 1.5" />
    <text y="2.6" text-anchor="middle" font-family="ui-sans-serif, system-ui, Arial, sans-serif" font-size="6" font-weight="900" letter-spacing=".4" fill="${ink}">OB</text>
  </g>
  `}
</svg>`;
}

/**
 * A note that prints one exact figure, in the colours of the bill that would
 * pay it. The small glyphs beside a price use the nearest denomination; a
 * reward uses this, so the art and the number can never disagree.
 */
export function valueNote(amount) {
  const total = Math.max(1, Math.round(Number(amount) || 0));
  const base = noteFor(total) || topNote(total);
  return { ...base, value: total, label: total.toLocaleString('en-US'), word: 'REWARD' };
}

/** The note glyph for a reward, printed at its exact amount. */
export function rewardNote(amount, extra = '') {
  const note = valueNote(amount);
  return `<i class="note${extra ? ` ${extra}` : ''}" style="${noteVars(note)}" aria-hidden="true">${noteSvg(note, 'chip')}</i>`;
}

/**
 * The small glyph beside any amount of Ouch Bucks: the biggest bill the amount
 * is worth, printed.
 */
export function noteMark(amount = 100, extra = '') {
  const note = topNote(amount);
  // the small glyphs sit at 18 px beside a number, so they carry the light
  // printing: paper, frame, portrait and the amount, and nothing finer
  const mode = /\bsmall\b/.test(extra) ? 'chip' : 'full';
  return `<i class="note${extra ? ` ${extra}` : ''}" style="${noteVars(note)}" aria-hidden="true">${noteSvg(note, mode)}</i>`;
}

/**
 * Print a note into every plain `i.note` under `root` that has no art yet: the
 * markup carries some money glyphs as empty boxes, and a few screens build them
 * before the amount is known. The note is picked from the figure printed in the
 * same row (`<b>3,000</b>`), else from `amount`, so a price shows its own bill.
 */
export function decorateNotes(root = document, amount = null) {
  if (!root || !root.querySelectorAll) return;
  for (const glyph of root.querySelectorAll('i.note')) {
    const art = glyph.firstElementChild;
    if (art && art.classList && art.classList.contains('note-art')) continue;
    const row = glyph.parentElement;
    const figure = row && row.tagName !== 'I' ? row.querySelector('b') : null;
    const near = figure ? Number(String(figure.textContent).replace(/[^0-9.]/g, '')) : 0;
    glyph.innerHTML = noteSvg(topNote(amount != null ? amount : near > 0 ? near : 100), 'chip');
  }
}

/** A fan of notes for an amount, largest first. */
export function noteFan(amount, cap = 4, extra = '') {
  const notes = fanNotes(amount, cap);
  // the biggest bill goes on top of the fan, where it can be read
  const stack = [...notes].reverse();
  return `<span class="note-fan${extra ? ` ${extra}` : ''}" aria-hidden="true">${
    stack
      .map((note, i) => `<i class="note" style="${noteVars(note)};--i:${i}">${noteSvg(note, i === stack.length - 1 ? 'full' : 'plain')}</i>`)
      .join('')
  }</span>`;
}
