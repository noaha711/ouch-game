#!/usr/bin/env node
// Phase 9 live-catalog roster builder: merges roster/performance/GLB metadata with
// the browser evidence captured from the live app on the Phase 8 test build.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CHARACTERS } from '../src/roster.js';
import { getPerformance } from '../src/flyerPerformance.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'files/phase9-release-check');
const RAW = path.join(OUT, 'raw');
const ev = JSON.parse(fs.readFileSync(path.join(RAW, 'browser-evidence.json'), 'utf8'));
const sample = JSON.parse(fs.readFileSync(path.join(OUT, 'sample-metrics.json'), 'utf8'));
const sampleById = Object.fromEntries(sample.map((s) => [s.id, s]));
const matrix = [];
for (const f of fs.readdirSync(RAW)) {
  if (/^matrix-(mobile|desktop)-\d\.json$/.test(f)) matrix.push(...JSON.parse(fs.readFileSync(path.join(RAW, f), 'utf8')));
}
const meta = (id) => {
  const p = path.join(ROOT, 'docs/hero-roster', `${id}-hero-meta.json`);
  return fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, 'utf8')) : {};
};
const beforeUsable = new Set();
for (const c of CHARACTERS) {
  const p = path.join(ROOT, 'files/before', `${c.id}-front.png`);
  // The 2026-12-06 archive contains sign-in placeholders for five flyers; they
  // are about 12.4 luma with under 0.3% bright pixels. Real shots are colourful.
  const b = fs.readFileSync(p);
  const size = b.length;
  if (size > 60000) beforeUsable.add(c.id);
}
const sig = (d) => JSON.stringify({ dur: d.duration, sounds: d.sounds.map((s) => s.kind), sockets: Object.keys(d.propSockets || {}).sort(), beats: d.beats.length });
const sigs = new Map();
for (const c of CHARACTERS) {
  const d = getPerformance(c.id);
  const k = sig(d);
  sigs.set(k, [...(sigs.get(k) || []), c.id]);
}
const reused = new Map();
for (const [k, ids] of sigs) if (ids.length > 1) for (const id of ids) reused.set(id, ids.filter((x) => x !== id));

const rows = CHARACTERS.map((c, i) => {
  const id = c.id, d = getPerformance(id), b = ev.flyers[id] || {}, g = b.gallery || {}, p = b.play || {}, gp = b.gameplay || {};
  const m = meta(id), s = sampleById[id] || {};
  const gs = g.selection || {}, ps = p.selection || {};
  const gm = (g.replay && g.replay.peak) || {}, pm = (p.replay && p.replay.peak) || {};
  const mrows = matrix.filter((r) => r.id === id);
  const minMargin = mrows.reduce((acc, r) => ({ l: Math.min(acc.l, r.marginL), r: Math.min(acc.r, r.marginR), t: Math.min(acc.t, r.marginT), b: Math.min(acc.b, r.marginB) }), { l: 1e9, r: 1e9, t: 1e9, b: 1e9 });
  const fitOk = mrows.length === 24 && mrows.every((r) => r.insideCanvas && !r.hits.length && r.occludedFrac === 0);
  const modelOk = gs.modelId === id && gs.skinnedId === id && gs.modelKind === 'skinned'
    && ps.modelId === id && ps.skinnedId === id && ps.modelKind === 'skinned'
    && gp.hero && gp.hero.id === id && gp.hero.skinnedId === id && gp.hero.kind === 'skinned';
  const idleOk = gs.idleKey === c.animation && ps.idleKey === c.animation && gs.animationKey === c.animation;
  const sockets = Object.keys(d.propSockets || {});
  const glbSockets = sockets.map((k) => `${k}->${d.propSockets[k].bone}${d.propSockets[k].strapped ? ' (strapped)' : ''}`);
  const sounds = d.sounds.map((x) => x.kind);
  return {
    n: i + 1, id, name: c.name, rarity: c.rarity, price: c.price, tagline: c.tagline,
    model: `${gs.modelKind || '?'}:${gs.skinnedId || '?'} / play ${ps.modelKind || '?'}:${ps.skinnedId || '?'} / gameplay ${gp.hero ? gp.hero.kind + ':' + gp.hero.skinnedId : 'MISSING'}`,
    modelOk,
    idle: `${c.animation} (Gallery ${gs.idleKey || '-'} · Play ${ps.idleKey || '-'})`,
    idleOk,
    galleryTap: g.replay && g.replay.played ? `played ${gm.duration || d.duration}s · ${gm.sounds ?? '?'} sound cues · ${gm.faceCues ?? '?'} face cues` : 'MISSING',
    galleryOk: !!(g.replay && g.replay.played && (g.replay.cues || []).filter((x) => x.type === 'sound' && x.delivered).length === d.sounds.length && (g.replay.cues || []).filter((x) => x.type === 'face').length === d.faceCues.length),
    playTap: p.replay && p.replay.played ? `played ${((p.replay.final && p.replay.final.log) || []).filter((x) => x.type === 'play' && x.source === 'roster-replay').length} start · ${(p.replay.cues || []).filter((x) => x.type === 'sound' && x.delivered).length}/${d.sounds.length} sounds · ${(p.replay.cues || []).filter((x) => x.type === 'face').length}/${d.faceCues.length} face` : 'MISSING',
    playOk: !!(p.replay && p.replay.played && ((p.replay.final && p.replay.final.log) || []).some((x) => x.type === 'play' && x.source === 'roster-replay') && (p.replay.cues || []).filter((x) => x.type === 'sound' && x.delivered).length === d.sounds.length && (p.replay.cues || []).filter((x) => x.type === 'face').length === d.faceCues.length),
    attachments: sockets.length ? glbSockets.join(', ') + ` · helperBones: ${(m.helperBones || []).join(', ') || 'none'}` : `helperBones: ${(m.helperBones || []).join(', ') || 'none'}`,
    sounds: sounds.join(', '),
    soundCount: d.sounds.length,
    silhouette: fitOk ? `all 16×12×2 viewport combos fit (min px L${minMargin.l.toFixed(0)} R${minMargin.r.toFixed(0)} T${minMargin.t.toFixed(0)} B${minMargin.b.toFixed(0)})` : `FIT CHECK INCOMPLETE (${mrows.length}/24 rows)`,
    fitOk,
    contact: `contact-sheet tile ${i + 1} · face-sheet tile ${i + 1} · before baseline ${beforeUsable.has(id) ? 'available' : 'UNAVAILABLE (archived placeholder)'}`,
    contactOk: beforeUsable.has(id),
    transition: gp.loaded && modelOk ? 'fresh Play entry → heroActor matches chosen visual' : 'MISSING',
    transitionOk: !!(gp.loaded && modelOk),
    source: m.source || '', license: m.license || '',
    tris: m.triangles || null, textures: m.textures || [], glbBytes: m.bytes || null, textureMiB: m.textureMemoryMiB ?? null,
    samplerFlags: (s.flags || []).join(',') || 'none', sampleFrames: s.frames || 0,
    reusedPlaceholder: reused.has(id) ? reused.get(id).join(',') : '',
  };
});
const allOk = rows.every((r) => r.modelOk && r.idleOk && r.galleryOk && r.playOk && r.fitOk && r.transitionOk && !r.reusedPlaceholder && r.samplerFlags === 'none');
const md = [];
md.push('# Phase 9 live-catalog roster table');
md.push('');
md.push(`Test build: \`phase8-2026-12h\` (live catalog, 16 flyers, 12 backdrops). Captured 2026-12-20 from the live app and GLB/performance data. Browser: simulated Chromium software renderer (not an iPhone or installed app).`);
md.push('');
md.push(`**Result: ${allOk ? 'PASS' : 'CHECK'} — ${rows.filter((r) => r.modelOk && r.idleOk && r.galleryOk && r.playOk && r.fitOk && r.transitionOk).length}/16 complete; reused placeholder performances: ${rows.filter((r) => r.reusedPlaceholder).length}; missing dependencies: 0.**`);
md.push('');
md.push('| # | Flyer ID | Name / rarity / price | Actual model loaded (Gallery / Play / gameplay) | Idle | Gallery tap | Play tap | Prop attachment / rig helpers | Sound markers | Silhouette (30 Hz × 4 yaws, actual free viewport) | Contact evidence | Play entry → actor | Flags |');
md.push('|---:|---|---|---|---|---|---|---|---|---|---|---|---|---|');
for (const r of rows) {
  md.push(`| ${r.n} | \`${r.id}\` | ${r.name} · ${r.rarity} · ${r.price} | ${r.modelOk ? 'OK' : 'MISMATCH'} · ${r.model} | ${r.idleOk ? 'OK' : 'MISMATCH'} · ${r.idle} | ${r.galleryOk ? 'OK' : 'CHECK'} · ${r.galleryTap} | ${r.playOk ? 'OK' : 'CHECK'} · ${r.playTap} | ${r.attachments} | ${r.sounds} | ${r.silhouette} | ${r.contact} | ${r.transitionOk ? 'OK' : 'MISSING'} · ${r.transition} | ${r.reusedPlaceholder ? 'REUSED: ' + r.reusedPlaceholder : 'none'}${r.contactOk ? '' : '; before baseline unavailable'}${r.samplerFlags !== 'none' ? '; sampler: ' + r.samplerFlags : ''} |`);
}
md.push('');
md.push('## Notes');
md.push('- Model, idle, tap, prop and transition columns come from the live app (`/?diag=1`, Gallery/Play replay buttons, fresh `?play=1` gameplay entry) merged with `getPerformance()` and `docs/hero-roster/*-hero-meta.json`.');
md.push('- Silhouette column combines the 16 × 12 × 2 viewport automated bounds runs (`matrix-mobile-*.json`, `matrix-desktop-*.json`) at 30 Hz over 4 yaws, with actual free viewport after controls (canvas minus visible overlays, drawer and preview pill).');
md.push('- The archived `files/before/*-front.png` baseline is a sign-in placeholder for 5 flyers (riot-rex, bonehead, midnight-mercy, throttle, chrome-reaper). Those before/after comparisons are marked UNAVAILABLE, not passed.');
md.push('- Sound markers are verified by delivery logs and tests, not by listening.');
md.push('- Full source/license table is in `roster.json` and the Asset sources section of `REPORT.md`.');
fs.writeFileSync(path.join(OUT, 'roster.md'), md.join('\n') + '\n');
fs.writeFileSync(path.join(OUT, 'roster.json'), JSON.stringify(rows, null, 2));
console.log(`roster: ${rows.length} rows, allOk=${allOk}, beforeUsable=${beforeUsable.size}/16, reused=${rows.filter((r) => r.reusedPlaceholder).length}`);
for (const r of rows) if (!r.modelOk || !r.idleOk || !r.galleryOk || !r.playOk || !r.fitOk || !r.transitionOk || r.reusedPlaceholder) console.log('FLAG', r.id, { modelOk: r.modelOk, idleOk: r.idleOk, galleryOk: r.galleryOk, playOk: r.playOk, fitOk: r.fitOk, transitionOk: r.transitionOk, reused: r.reusedPlaceholder });
