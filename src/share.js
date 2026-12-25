// The share card: a canvas rendering of the results X-ray, so a player can send
// the bill to friends. It is drawn rather than screenshotted because the WebGL
// frame cannot be read back on iOS Safari; everything that matters (score,
// stats, fractures, the bill) is reproduced in the same style as the results
// screen, which is all text and the skeleton SVG.

import { RARITY } from './characterCatalog.js';

const W = 1080;
const H = 1440;
const PAD = 64;
const AMBER = '#ffb02e';
const GOLD = '#ffd75e';
const RED = '#ff6b6b';
const INK = '#eaf3f8';
const FONT = 'ui-sans-serif, system-ui, -apple-system, "Helvetica Neue", Arial, sans-serif';

const fmt = (n) => Math.round(Number(n) || 0).toLocaleString('en-US');

function font(ctx, size, weight = 800) {
  ctx.font = `${weight} ${size}px ${FONT}`;
}

/** Draw a heading with letter spacing, left, centred or right aligned. */
function tracked(ctx, text, x, y, spacing, align = 'left') {
  font(ctx, ctx.__size || 20, ctx.__weight || 800);
  const widths = [];
  let total = 0;
  for (const ch of text) {
    const w = ctx.measureText(ch).width;
    widths.push(w);
    total += w;
  }
  total += spacing * Math.max(0, [...text].length - 1);
  let cx = align === 'center' ? x - total / 2 : align === 'right' ? x - total : x;
  [...text].forEach((ch, i) => {
    ctx.fillText(ch, cx, y);
    cx += widths[i] + spacing;
  });
}

function card(ctx, x, y, w, h, r, fill, stroke) {
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(x, y, w, h, r);
  else {
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 2;
    ctx.stroke();
  }
}

/** The results screen's skeleton, with its CSS baked in so it renders standalone. */
function skeletonSvg() {
  const node = document.querySelector('#results .skel');
  if (!node) return null;
  const clone = node.cloneNode(true);
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  clone.setAttribute('width', '200');
  clone.setAttribute('height', '440');
  const style = document.createElementNS('http://www.w3.org/2000/svg', 'style');
  style.textContent = `
    .bn{fill:#e6dfcd;stroke:#7d7159;stroke-width:2;stroke-linejoin:round;stroke-linecap:round}
    .bn.line{fill:none}
    .bn.soft{fill:#e6dfcd;opacity:.35;stroke-width:1}
    .bn.toot{stroke-width:1}
    .bn.w2{stroke-width:2}.bn.w3{stroke-width:3}.bn.w4{stroke-width:4}.bn.w5{stroke-width:5}
    .bn.w6{stroke-width:6}.bn.w7{stroke-width:7}.bn.w9{stroke-width:9}.bn.w10{stroke-width:10}
    .bn.w11{stroke-width:11}.bn.w12{stroke-width:12}.bn.w13{stroke-width:13}
    .dark{fill:#0a0e12;stroke:none}
    .crack{fill:none;stroke:#120c05;stroke-width:2.6;stroke-linecap:round;opacity:0}
    .bone.hurt .bn{stroke:#ffb02e}
    .bone.hurt .bn:not(.line):not(.soft){fill:#ffb98a}
    .bone.hurt .bn.line{fill:none}
    .bone.hurt[data-sev="2"] .bn{stroke:#ff7a2e}
    .bone.hurt[data-sev="2"] .bn:not(.line):not(.soft){fill:#ffa07a}
    .bone.hurt[data-sev="3"] .bn{stroke:#ff4b4b}
    .bone.hurt[data-sev="3"] .bn:not(.line):not(.soft){fill:#ff8f8f}
    .bone.hurt .dark{fill:#1a0a06}
    .bone.hurt .crack{opacity:1;stroke-dashoffset:0}
  `;
  clone.insertBefore(style, clone.firstChild);
  return new XMLSerializer().serializeToString(clone);
}

function loadSvg(src) {
  return new Promise((resolve) => {
    if (!src) return resolve(null);
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(src)}`;
  });
}

/** Paint the whole share card; resolves with the canvas (never rejects). */
export async function drawResultsCard(data) {
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  const rows = data?.rows || [];
  const stats = data?.stats || {};
  const score = Number(data?.score) || 0;
  const bill = Number(data?.bill) || 0;

  // ---- background, the same dark slab the results screen sits on
  const bg = ctx.createLinearGradient(0, 0, W * 0.6, H);
  bg.addColorStop(0, '#17222c');
  bg.addColorStop(0.55, '#0a0e12');
  bg.addColorStop(1, '#06080a');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);
  const glow = ctx.createRadialGradient(W * 0.18, 0, 0, W * 0.18, 0, W * 1.1);
  glow.addColorStop(0, '#ffb02e14');
  glow.addColorStop(1, '#ffb02e00');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);

  // ---- header
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  ctx.__size = 22;
  ctx.fillStyle = 'rgba(234,243,248,0.45)';
  tracked(ctx, `LAUNCH ${data?.turn ?? 1} · ${data?.reason ?? ''}`.toUpperCase(), PAD, 98, 4.4);

  ctx.__size = 40;
  ctx.fillStyle = AMBER;
  tracked(ctx, 'RESULTS', PAD, 156, 7);

  ctx.__size = 22;
  ctx.fillStyle = 'rgba(234,243,248,0.4)';
  tracked(ctx, `BEST ${fmt(data?.best ?? score)}`, W - PAD, 98, 4.4, 'right');

  // ---- score
  ctx.__size = 20;
  ctx.fillStyle = 'rgba(234,243,248,0.45)';
  tracked(ctx, 'SCORE', PAD, 232, 5.4);

  font(ctx, 150, 900);
  ctx.save();
  ctx.shadowColor = 'rgba(255,176,46,0.55)';
  ctx.shadowBlur = 42;
  ctx.fillStyle = GOLD;
  const scoreText = fmt(score);
  ctx.fillText(scoreText, PAD - 2, 366);
  const scoreWidth = ctx.measureText(scoreText).width;
  ctx.restore();

  if (data?.isBest) {
    const px = PAD + scoreWidth + 30;
    const py = 288;
    const label = 'NEW HIGH SCORE';
    font(ctx, 20, 900);
    const pw = ctx.measureText(label).width + 44;
    card(ctx, px, py, pw, 46, 23, GOLD);
    ctx.fillStyle = '#2a1a00';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, px + 22, py + 25);
    ctx.textBaseline = 'alphabetic';
  }

  // ---- the five numbers the launch is remembered by
  const cards = [
    ['DISTANCE', `${fmt(stats.distance)} m`],
    ['IMPACTS', fmt(stats.impacts)],
    ['DESTROYED', fmt(stats.destroyed)],
    ['BEST COMBO', `x${stats.bestCombo || 1}`],
    ['BEST IMPACT', fmt(stats.bestImpact)],
  ];
  const gridTop = 408;
  const cols = 3;
  const gap = 16;
  const cw = (W - PAD * 2 - gap * (cols - 1)) / cols;
  const ch = 96;
  cards.forEach(([label, value], i) => {
    const col = i % cols;
    const row = Math.floor(i / cols);
    const x = PAD + col * (cw + gap);
    const y = gridTop + row * (ch + gap);
    card(ctx, x, y, cw, ch, 22, 'rgba(255,255,255,0.035)', 'rgba(255,255,255,0.06)');
    ctx.__size = 16;
    ctx.fillStyle = 'rgba(234,243,248,0.45)';
    tracked(ctx, label, x + 22, y + 34, 3.2);
    ctx.textBaseline = 'alphabetic';
    font(ctx, 34, 900);
    ctx.fillStyle = INK;
    ctx.fillText(value, x + 22, y + 78);
  });

  // ---- skeleton + fracture list
  const skelImg = await loadSvg(skeletonSvg());
  const skelTop = 630;
  const skelH = 480;
  if (skelImg) {
    const halo = ctx.createRadialGradient(PAD + 98, skelTop + skelH / 2, 10, PAD + 98, skelTop + skelH / 2, 230);
    halo.addColorStop(0, 'rgba(127,212,255,0.12)');
    halo.addColorStop(1, 'rgba(127,212,255,0)');
    ctx.fillStyle = halo;
    ctx.fillRect(PAD - 60, skelTop - 30, 340, skelH + 60);
    const sw = (200 / 440) * skelH;
    ctx.drawImage(skelImg, PAD, skelTop, sw, skelH);
  }

  const listX = skelImg ? PAD + (200 / 440) * skelH + 48 : PAD;
  const listW = W - PAD - listX;
  ctx.__size = 18;
  ctx.fillStyle = 'rgba(234,243,248,0.45)';
  tracked(ctx, 'FRACTURES', listX, skelTop + 4, 5);

  if (!rows.length) {
    font(ctx, 30, 900);
    ctx.fillStyle = '#7df0c6';
    ctx.fillText('NOT A SCRATCH', listX, skelTop + 74);
  } else {
    const maxRows = 7;
    const shown = rows.slice(0, maxRows);
    const rowH = 54;
    const rowGap = 12;
    shown.forEach((row, i) => {
      const y = skelTop + 34 + i * (rowH + rowGap);
      const sev = Number(row.rank) || 1;
      const accent = sev >= 3 ? '#ff4b4b' : sev === 2 ? '#ff7a2e' : AMBER;
      card(ctx, listX, y, listW, rowH, 14, 'rgba(255,255,255,0.035)', 'rgba(255,255,255,0.05)');
      ctx.fillStyle = accent;
      ctx.fillRect(listX, y + 10, 5, rowH - 20);

      font(ctx, 25, 800);
      ctx.fillStyle = 'rgba(234,243,248,0.95)';
      let label = row.label;
      while (ctx.measureText(label).width > listW - 240 && label.length > 3) {
        label = label.slice(0, -1);
      }
      ctx.fillText(label, listX + 24, y + 24);

      font(ctx, 15, 900);
      ctx.fillStyle = accent;
      ctx.fillText(row.severity, listX + 24, y + 45);

      font(ctx, 24, 800);
      ctx.fillStyle = 'rgba(234,243,248,0.6)';
      ctx.textAlign = 'right';
      ctx.fillText(`$${fmt(row.cost)}`, listX + listW - 22, y + 34);
      ctx.textAlign = 'left';
    });
    if (rows.length > maxRows) {
      font(ctx, 19, 800);
      ctx.fillStyle = 'rgba(234,243,248,0.4)';
      const lastY = skelTop + 34 + shown.length * (rowH + rowGap);
      ctx.fillText(`+ ${rows.length - maxRows} MORE FRACTURES`, listX + 4, lastY + 4);
    }
  }

  // ---- the bill
  ctx.strokeStyle = 'rgba(255,255,255,0.08)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(PAD, 1172);
  ctx.lineTo(W - PAD, 1172);
  ctx.stroke();

  ctx.__size = 20;
  ctx.fillStyle = 'rgba(234,243,248,0.8)';
  tracked(ctx, 'HOSPITAL BILL', PAD, 1226, 4.6);

  font(ctx, 58, 900);
  ctx.save();
  ctx.shadowColor = 'rgba(255,75,75,0.35)';
  ctx.shadowBlur = 26;
  ctx.fillStyle = RED;
  ctx.textAlign = 'right';
  ctx.fillText(`$${fmt(bill)}`, W - PAD, 1236);
  ctx.restore();
  ctx.textAlign = 'left';

  if (rows.length) {
    const subtotal = data.subtotal ?? rows.reduce((sum, r) => sum + r.cost, 0);
    const ambulance = data.ambulance ?? Math.max(0, bill - subtotal);
    font(ctx, 20, 800);
    ctx.fillStyle = 'rgba(234,243,248,0.55)';
    ctx.fillText(`FRACTURES $${fmt(subtotal)} + AMBULANCE $${fmt(ambulance)} = $${fmt(bill)}`, PAD, 1280);
  }

  // ---- footer
  ctx.__size = 36;
  ctx.fillStyle = AMBER;
  tracked(ctx, 'OUCH', PAD, 1360, 8);
  ctx.__size = 18;
  ctx.fillStyle = 'rgba(234,243,248,0.3)';
  // a preview hostname can be far too long to sit next to the wordmark
  let footer = location.host;
  font(ctx, 18, 800);
  if (ctx.measureText(footer).width > W - PAD * 2 - 260) footer = 'THINK YOU CAN DO WORSE?';
  tracked(ctx, footer, W - PAD, 1358, 1.6, 'right');

  return canvas;
}

function toBlob(canvas, type = 'image/png', quality) {
  return new Promise((resolve) => {
    if (canvas.toBlob) canvas.toBlob((b) => resolve(b), type, quality);
    else resolve(null);
  });
}

function shareText(data) {
  const score = fmt(data?.score);
  const bill = fmt(data?.bill);
  return `OUCH — launch ${data?.turn ?? 1}: ${score} pts and a $${bill} hospital bill. Think you can do worse?`;
}

const fileName = (data) => `ouch-launch-${data.turn ?? 1}.png`;

let preparedData = null;
let preparedFile = null;

/** Build the share image ahead of the tap, so the share sheet opens inside the
 *  touch that asked for it (iOS refuses a share that arrives too late). */
export function prepareResultsCard(data) {
  if (!data) return;
  preparedData = data;
  preparedFile = null;
  drawResultsCard(data)
    .then((canvas) => toBlob(canvas))
    .then((blob) => {
      if (!blob || preparedData !== data) return;
      preparedFile = new File([blob], fileName(data), { type: 'image/png' });
    })
    .catch(() => {});
}

function saveFile(file) {
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = file.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  return 'saved';
}

/** Hand the file to the native share sheet, or save it where that is missing. */
function openShare(file, data) {
  const payload = { title: 'OUCH', text: shareText(data), files: [file] };
  if (navigator.share && navigator.canShare && navigator.canShare(payload)) {
    return navigator.share(payload).then(
      () => 'shared',
      (err) => (err && err.name === 'AbortError' ? 'cancelled' : saveFile(file)),
    );
  }
  return Promise.resolve(saveFile(file));
}

/**
 * Share the results image. Returns 'shared' | 'saved' | 'cancelled' | 'failed'.
 * When the image was prepared while the X-ray opened, the share sheet is opened
 * synchronously here, inside the player's tap.
 */
export function shareResults(data) {
  if (!data) return Promise.resolve('failed');
  if (preparedFile && preparedData === data) return openShare(preparedFile, data);
  return drawResultsCard(data)
    .then((canvas) => toBlob(canvas))
    .then((blob) => (blob ? openShare(new File([blob], fileName(data), { type: 'image/png' }), data) : 'failed'));
}

/* --------------------------------------------------------- character card */
//
// A flyer's card, drawn rather than screenshotted for the same reason as the
// results card: the WebGL preview cannot be read back on iOS Safari. The figure
// is painted from the flyer's own palette, so the card is recognisably that
// character and not a generic silhouette.

const CARD_W = 1080;
const CARD_H = 1350;
const CARD_PAD = 72;

/** A 0xrrggbb number as a CSS colour, with a fallback. */
function hex(value, fallback) {
  return Number.isFinite(value) ? `#${(value >>> 0).toString(16).padStart(6, '0').slice(-6)}` : fallback;
}

function rrect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(x, y, w, h, r);
  else {
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }
}

/** Wrap a line of text to a width, at most `max` lines. */
function wrap(ctx, text, x, y, maxWidth, lineHeight, max = 3) {
  const words = String(text || '').split(/\s+/);
  const lines = [];
  let line = '';
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (ctx.measureText(next).width > maxWidth && line) {
      lines.push(line);
      line = word;
      if (lines.length === max) break;
    } else {
      line = next;
    }
  }
  if (lines.length < max && line) lines.push(line);
  lines.forEach((text2, i) => ctx.fillText(text2, x, y + i * lineHeight));
  return lines.length;
}

/** The flyer, painted from their palette: head, torso, arms, legs, shoes. */
function drawFlyer(ctx, cx, baseY, u, palette = {}) {
  const skin = hex(palette.skin, '#e8b98f');
  const top = hex(palette.hoodie ?? palette.tank, '#3a4a5a');
  const legs = hex(palette.jeans, '#2b3440');
  const shoes = hex(palette.shoe, '#14181d');
  const hair = hex(palette.hair, '#2a1d16');

  // contact shadow on the stage floor
  const shadow = ctx.createRadialGradient(cx, baseY + 4, 0, cx, baseY + 4, 150 * u);
  shadow.addColorStop(0, 'rgba(0,0,0,0.55)');
  shadow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = shadow;
  ctx.beginPath();
  ctx.ellipse(cx, baseY + 4, 150 * u, 30 * u, 0, 0, Math.PI * 2);
  ctx.fill();

  // legs and shoes
  ctx.fillStyle = legs;
  rrect(ctx, cx - 52 * u, baseY - 200 * u, 44 * u, 190 * u, 16 * u);
  ctx.fill();
  rrect(ctx, cx + 8 * u, baseY - 200 * u, 44 * u, 190 * u, 16 * u);
  ctx.fill();
  ctx.fillStyle = shoes;
  rrect(ctx, cx - 58 * u, baseY - 22 * u, 58 * u, 24 * u, 10 * u);
  ctx.fill();
  rrect(ctx, cx + 2 * u, baseY - 22 * u, 58 * u, 24 * u, 10 * u);
  ctx.fill();

  // arms, hanging a little away from the body
  ctx.fillStyle = top;
  ctx.save();
  ctx.translate(cx - 78 * u, baseY - 372 * u);
  ctx.rotate(0.16);
  rrect(ctx, -20 * u, 0, 40 * u, 170 * u, 18 * u);
  ctx.fill();
  ctx.restore();
  ctx.save();
  ctx.translate(cx + 78 * u, baseY - 372 * u);
  ctx.rotate(-0.16);
  rrect(ctx, -20 * u, 0, 40 * u, 170 * u, 18 * u);
  ctx.fill();
  ctx.restore();
  // hands
  ctx.fillStyle = skin;
  ctx.beginPath();
  ctx.arc(cx - 96 * u, baseY - 196 * u, 21 * u, 0, Math.PI * 2);
  ctx.arc(cx + 96 * u, baseY - 196 * u, 21 * u, 0, Math.PI * 2);
  ctx.fill();

  // torso
  ctx.fillStyle = top;
  rrect(ctx, cx - 82 * u, baseY - 392 * u, 164 * u, 208 * u, 34 * u);
  ctx.fill();
  // a hood collar, so the top reads as clothing and not a slab
  ctx.fillStyle = 'rgba(0,0,0,0.22)';
  rrect(ctx, cx - 46 * u, baseY - 392 * u, 92 * u, 34 * u, 17 * u);
  ctx.fill();

  // neck and head
  ctx.fillStyle = skin;
  rrect(ctx, cx - 18 * u, baseY - 424 * u, 36 * u, 40 * u, 10 * u);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(cx, baseY - 470 * u, 54 * u, 0, Math.PI * 2);
  ctx.fill();
  // hair cap
  ctx.fillStyle = hair;
  ctx.beginPath();
  ctx.arc(cx, baseY - 476 * u, 55 * u, Math.PI * 1.06, Math.PI * 1.94);
  ctx.fill();
  // glasses
  ctx.fillStyle = 'rgba(12,18,24,0.85)';
  rrect(ctx, cx - 40 * u, baseY - 486 * u, 32 * u, 20 * u, 6 * u);
  ctx.fill();
  rrect(ctx, cx + 8 * u, baseY - 486 * u, 32 * u, 20 * u, 6 * u);
  ctx.fill();
  ctx.fillRect(cx - 8 * u, baseY - 480 * u, 16 * u, 4 * u);
}

/**
 * Paint a flyer's share card. `opts.owned` and `opts.equipped` decide the status
 * line, so a card sent from the roster says the same thing the screen says.
 */
export async function drawCharacterCard(character, opts = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = CARD_W;
  canvas.height = CARD_H;
  const ctx = canvas.getContext('2d');
  const rarity = RARITY[character?.rarity] || RARITY.common;
  const accent = rarity.color;

  // ---- background: the venue at night, lit by the flyer's own rarity
  const bg = ctx.createLinearGradient(0, 0, CARD_W * 0.4, CARD_H);
  bg.addColorStop(0, '#131c26');
  bg.addColorStop(0.5, '#080c11');
  bg.addColorStop(1, '#04070a');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, CARD_W, CARD_H);
  const glow = ctx.createRadialGradient(CARD_W / 2, 120, 0, CARD_W / 2, 120, CARD_W * 0.95);
  glow.addColorStop(0, `${accent}33`);
  glow.addColorStop(0.55, `${accent}12`);
  glow.addColorStop(1, `${accent}00`);
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, CARD_W, CARD_H);

  // ---- header
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  ctx.__size = 40;
  ctx.fillStyle = AMBER;
  tracked(ctx, 'OUCH', CARD_PAD, 108, 8);
  ctx.__size = 18;
  ctx.fillStyle = 'rgba(234,243,248,0.42)';
  tracked(ctx, 'CHARACTER CARD', CARD_W - CARD_PAD, 104, 4.2, 'right');

  // ---- the stage the flyer stands on
  const stageY = 168;
  const stageH = 700;
  const stageW = CARD_W - CARD_PAD * 2;
  const stage = ctx.createLinearGradient(0, stageY, 0, stageY + stageH);
  stage.addColorStop(0, `${accent}2e`);
  stage.addColorStop(0.55, `${accent}10`);
  stage.addColorStop(1, 'rgba(255,255,255,0.02)');
  card(ctx, CARD_PAD, stageY, stageW, stageH, 34, stage, `${accent}66`);

  // the initial, huge and faint, behind the figure
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  font(ctx, 620, 900);
  ctx.fillStyle = `${accent}12`;
  ctx.fillText((character?.name || '?').slice(0, 1), CARD_W / 2, stageY + stageH * 0.52);
  ctx.restore();

  // a spotlight cone and the floor line
  const cone = ctx.createLinearGradient(0, stageY, 0, stageY + stageH);
  cone.addColorStop(0, 'rgba(255,236,200,0.16)');
  cone.addColorStop(0.7, 'rgba(255,236,200,0.03)');
  cone.addColorStop(1, 'rgba(255,236,200,0)');
  ctx.fillStyle = cone;
  ctx.beginPath();
  ctx.moveTo(CARD_W / 2 - 90, stageY);
  ctx.lineTo(CARD_W / 2 + 90, stageY);
  ctx.lineTo(CARD_W / 2 + 330, stageY + stageH);
  ctx.lineTo(CARD_W / 2 - 330, stageY + stageH);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.08)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(CARD_PAD + 20, stageY + stageH - 96);
  ctx.lineTo(CARD_W - CARD_PAD - 20, stageY + stageH - 96);
  ctx.stroke();

  drawFlyer(ctx, CARD_W / 2, stageY + stageH - 64, 1.25, character?.palette || {});

  // ---- name, rarity, tagline
  let y = stageY + stageH + 96;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  font(ctx, 92, 900);
  ctx.fillStyle = '#ffffff';
  let name = character?.name || 'FLYER';
  while (ctx.measureText(name).width > CARD_W - CARD_PAD * 2 && name.length > 3) name = name.slice(0, -1);
  ctx.fillText(name, CARD_PAD, y);

  // the rarity, as a pill in its own colour
  font(ctx, 22, 900);
  const label = rarity.label;
  const pillW = ctx.measureText(label).width + 52;
  card(ctx, CARD_PAD, y + 26, pillW, 46, 23, `${accent}22`, `${accent}88`);
  ctx.fillStyle = accent;
  ctx.textBaseline = 'middle';
  ctx.fillText(label, CARD_PAD + 26, y + 50);
  ctx.textBaseline = 'alphabetic';

  // status, on the same line, right aligned
  const status = opts.equipped ? 'EQUIPPED' : opts.owned ? 'OWNED' : 'LOCKED';
  ctx.__size = 20;
  ctx.fillStyle = opts.owned ? 'rgba(234,243,248,0.55)' : 'rgba(234,243,248,0.35)';
  tracked(ctx, status, CARD_W - CARD_PAD, y + 50, 4, 'right');

  y += 106;
  ctx.__size = 20;
  ctx.fillStyle = AMBER;
  tracked(ctx, String(character?.tagline || character?.personality || '').toUpperCase(), CARD_PAD, y, 3.4);

  // ---- the flyer's own line
  y += 62;
  font(ctx, 40, 800);
  ctx.fillStyle = 'rgba(234,243,248,0.92)';
  wrap(ctx, `\u201c${character?.quote || character?.blurb || ''}\u201d`, CARD_PAD, y, CARD_W - CARD_PAD * 2, 52, 3);

  // ---- footer
  ctx.strokeStyle = 'rgba(255,255,255,0.08)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(CARD_PAD, CARD_H - 150);
  ctx.lineTo(CARD_W - CARD_PAD, CARD_H - 150);
  ctx.stroke();
  ctx.__size = 26;
  ctx.fillStyle = AMBER;
  tracked(ctx, 'OUCH', CARD_PAD, CARD_H - 92, 6);
  ctx.__size = 17;
  ctx.fillStyle = 'rgba(234,243,248,0.34)';
  tracked(ctx, 'RAGDOLL MAYHEM', CARD_PAD + 150, CARD_H - 92, 3.2);
  let footer = location.host;
  font(ctx, 17, 800);
  if (ctx.measureText(footer).width > 380) footer = 'THINK YOU CAN DO WORSE?';
  tracked(ctx, footer, CARD_W - CARD_PAD, CARD_H - 92, 1.4, 'right');

  return canvas;
}

function characterText(character, opts = {}) {
  const rarity = (RARITY[character?.rarity] || RARITY.common).label;
  const status = opts.equipped ? 'equipped' : opts.owned ? 'owned' : 'locked';
  return `OUCH — ${character?.name || 'flyer'} (${rarity}, ${status}). \u201c${character?.quote || character?.blurb || ''}\u201d Think you can do worse?`;
}

const characterFileName = (character) => `ouch-flyer-${String(character?.id || 'card')}.png`;

/* ------------------------------------------------------- gallery photograph */

const galleryFileName = (character) => `ouch-gallery-${String(character?.id || 'flyer')}.jpg`;

function galleryText(character, backdrop) {
  return `OUCH — ${character?.name || 'my flyer'} in ${backdrop?.name || 'the gallery'}. Think you can do worse?`;
}

/**
 * Share a photograph of the flyer in the room behind them. The gallery draws
 * the picture (it owns the renderer and the painting); this hands the file to
 * the native sheet, or saves it where there is no sheet.
 * Resolves 'shared' | 'saved' | 'cancelled' | 'failed'.
 */
export function shareGalleryShot(canvas, { character = null, backdrop = null } = {}) {
  if (!canvas) return Promise.resolve('failed');
  // a photograph, not a screenshot: JPEG keeps the file small and the encode
  // short, which is what lets the sheet open while the tap is still fresh
  return toBlob(canvas, 'image/jpeg', 0.92).then((blob) => {
    if (!blob) return 'failed';
    return shareGalleryFile(new File([blob], galleryFileName(character), { type: 'image/jpeg' }), { character, backdrop });
  });
}

/**
 * Hand an already-built photograph to the native sheet. Called straight from
 * the tap, with no await before it, because a phone only opens the sheet while
 * the tap is still fresh.
 */
export function shareGalleryFile(file, { character = null, backdrop = null } = {}) {
  if (!file) return Promise.resolve('failed');
  const text = galleryText(character, backdrop);
  const payload = { title: 'OUCH', text, files: [file] };
  if (navigator.share && navigator.canShare && navigator.canShare(payload)) {
    return navigator.share(payload).then(
      () => 'shared',
      (err) => (err && err.name === 'AbortError' ? 'cancelled' : saveFile(file)),
    );
  }
  copyText(text);
  return Promise.resolve(saveFile(file));
}

/** Build the photograph ahead of the tap, so the sheet opens inside it. */
export function fileFromCanvas(canvas, character) {
  return toBlob(canvas, 'image/jpeg', 0.92).then((blob) => (blob ? new File([blob], galleryFileName(character), { type: 'image/jpeg' }) : null));
}

/** Explicit save/download for a ready photograph. Resolves 'saved' | 'failed'. */
export function saveGalleryFile(file) {
  if (!file) return Promise.resolve('failed');
  try {
    return Promise.resolve(saveFile(file));
  } catch (e) {
    return Promise.resolve('failed');
  }
}

let preparedChar = null;

/** Build the card ahead of the tap, so the share sheet opens inside it. */
export function prepareCharacterCard(character, opts = {}) {
  if (!character) return;
  const id = character.id;
  drawCharacterCard(character, opts)
    .then((canvas) => toBlob(canvas))
    .then((blob) => {
      if (!blob) return;
      preparedChar = { id, file: new File([blob], characterFileName(character), { type: 'image/png' }) };
    })
    .catch(() => {});
}

/** Copy a short text summary; resolves false when the browser says no. */
function copyText(text) {
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).then(() => true, () => false);
    }
  } catch (e) { /* no clipboard: the saved image still carries the card */ }
  return Promise.resolve(false);
}

/**
 * Share a flyer's card. Returns 'shared' | 'saved' | 'cancelled' | 'failed'.
 * When the native sheet is missing the image is saved and the text is copied,
 * so the card still leaves the device one way or another.
 */
export function shareCharacter(character, opts = {}) {
  if (!character) return Promise.resolve('failed');
  const text = characterText(character, opts);
  const go = (file) => {
    if (!file) return Promise.resolve('failed');
    const payload = { title: 'OUCH', text, files: [file] };
    if (navigator.share && navigator.canShare && navigator.canShare(payload)) {
      return navigator.share(payload).then(
        () => 'shared',
        (err) => (err && err.name === 'AbortError' ? 'cancelled' : saveFile(file)),
      );
    }
    copyText(text);
    return Promise.resolve(saveFile(file));
  };
  if (preparedChar && preparedChar.id === character.id) return go(preparedChar.file);
  return drawCharacterCard(character, opts)
    .then((canvas) => toBlob(canvas))
    .then((blob) => go(blob ? new File([blob], characterFileName(character), { type: 'image/png' }) : null));
}
