#!/usr/bin/env node
// Regenerates the asset table in AUDIO-LICENSING-REGISTER.md from the shipped
// library, so the register can never drift from what the game actually plays.
//
//   node tools/audio-register.mjs            rewrite the table
//   node tools/audio-register.mjs --verify   also HEAD-check every direct link
//
// Every pack here is CC0 1.0. If a pack with a different licence is ever added,
// its entry must state the licence and whether attribution is required — the
// script refuses to write a row it cannot attribute.

import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { AUDIO_LIBRARY } from '../src/audio-library.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const REGISTER = join(root, 'AUDIO-LICENSING-REGISTER.md');
const VERIFY = process.argv.includes('--verify');

const PACKS = {
  kenney_impacts: {
    creator: 'Kenney',
    pack: 'Impact Sounds',
    page: 'https://kenney.nl/assets/impact-sounds',
    mirror: 'https://cc0-sounds.netlify.app/download/kenney_impactsounds',
    direct: (base) => `https://cc0-sounds.netlify.app/sounds/kenney_impactsounds/Audio/${base}.ogg`,
  },
  kenney_interface: {
    creator: 'Kenney',
    pack: 'Interface Sounds',
    page: 'https://kenney.nl/assets/interface-sounds',
    mirror: 'https://cc0-sounds.netlify.app/download/kenney_interfacesounds',
    direct: (base) => `https://cc0-sounds.netlify.app/sounds/kenney_interfacesounds/Audio/${base.replace(/^ui_/, '')}.ogg`,
  },
  kenney_casino: {
    creator: 'Kenney',
    pack: 'Casino Audio',
    page: 'https://kenney.nl/assets/casino-audio',
    mirror: 'https://cc0-sounds.netlify.app/download/kenney_casinoaudio',
    direct: (base) => `https://cc0-sounds.netlify.app/sounds/kenney_casinoaudio/Audio/${base.replace(/^coin_/, '')}.ogg`,
  },
  oga100: {
    creator: 'rubberduck',
    pack: '100 CC0 SFX',
    page: 'https://opengameart.org/content/100-cc0-sfx',
    direct: 'https://opengameart.org/sites/default/files/100-CC0-SFX_0.zip',
    inside: true,
  },
  oga75: {
    creator: 'rubberduck',
    pack: '75 CC0 breaking / falling / hit sfx',
    page: 'https://opengameart.org/content/75-cc0-breaking-falling-hit-sfx',
    direct: 'https://opengameart.org/sites/default/files/sfx_breaking_and_falling.zip',
    inside: true,
  },
  oga40: {
    creator: 'rubberduck',
    pack: '40 CC0 water / splash / slime SFX',
    page: 'https://opengameart.org/content/40-cc0-water-splash-slime-sfx',
    direct: 'https://opengameart.org/sites/default/files/water-splash-slime-sfx.zip',
    inside: true,
  },
  ignasd: {
    creator: 'IgnasD',
    pack: 'High traffic road sounds',
    page: 'https://opengameart.org/content/high-traffic-road-sounds',
    direct: 'https://opengameart.org/sites/default/files/gatve%20Varniu_2.ogg',
  },
  bigsoundbank: {
    creator: 'Joseph SARDIN (BigSoundBank)',
    pack: 'Outdoor pool atmosphere (s0434)',
    page: 'https://bigsoundbank.com/outdoor-pool-atmosphere-s0434.html',
    direct: 'https://bigsoundbank.com/UPLOAD/ogg/0434.ogg',
  },
};

// Sling, air and body sounds come from individual BigSoundBank recordings, so
// each one carries its own page and download rather than a pack link.
const SINGLES = Object.assign(
  {},
  JSON.parse(readFileSync(join(root, 'tools', 'sling-sources.json'), 'utf8')),
  JSON.parse(readFileSync(join(root, 'tools', 'voice-sources.json'), 'utf8')),
  JSON.parse(readFileSync(join(root, 'tools', 'dst-sources.json'), 'utf8')),
  JSON.parse(readFileSync(join(root, 'tools', 'uj-sources.json'), 'utf8')),
  JSON.parse(readFileSync(join(root, 'tools', 'wp-sources.json'), 'utf8')),
  JSON.parse(readFileSync(join(root, 'tools', 'fx-sources.json'), 'utf8')),
  JSON.parse(readFileSync(join(root, 'tools', 'cash-sources.json'), 'utf8')),
);

function packOf(entry) {
  const n = entry.name;
  const single = SINGLES[n];
  if (single) {
    return { creator: single.creator, pack: single.pack, page: single.page, direct: single.direct };
  }
  if (n.startsWith('impact') || n.startsWith('footstep')) return PACKS.kenney_impacts;
  if (n.startsWith('ui_')) return PACKS.kenney_interface;
  if (n.startsWith('coin_')) return PACKS.kenney_casino;
  if (n.startsWith('crash_')) return PACKS.oga100;
  if (n.startsWith('brk_')) return PACKS.oga75;
  if (n.startsWith('water_')) return PACKS.oga40;
  if (n === 'amb_city_traffic') return PACKS.ignasd;
  if (n === 'amb_pool') return PACKS.bigsoundbank;
  return null;
}

const rows = [];
const missing = [];
for (const entry of AUDIO_LIBRARY) {
  const pack = packOf(entry);
  if (!pack) { missing.push(entry.name); continue; }
  const base = entry.file.split('/').pop().replace(/\.mp3$/, '');
  let direct = pack.direct;
  if (typeof pack.direct === 'function') direct = pack.direct(base);
  rows.push({ entry, pack, direct, base });
}
rows.sort((a, b) => (a.entry.group + a.entry.name).localeCompare(b.entry.group + b.entry.name));

// An audit trail for what actually shipped: one digest over every MP3.
const hash = createHash('sha256');
let bytes = 0;
for (const { entry } of [...rows].sort((a, b) => a.entry.file.localeCompare(b.entry.file))) {
  const path = join(root, 'public', entry.file.replace(/^\//, ''));
  const buf = readFileSync(path);
  bytes += statSync(path).size;
  hash.update(entry.file).update(buf);
}
const digest = hash.digest('hex');

const lines = [];
lines.push(`**${rows.length} assets — ${(bytes / 1048576).toFixed(2)} MiB of MP3 — every row CC0 1.0.**`);
lines.push('');
lines.push('| # | Asset | Group | Len (s) | Creator | Licence | Source page | Direct download |');
lines.push('| ---: | --- | --- | ---: | --- | --- | --- | --- |');
rows.forEach(({ entry, pack, direct, base }, i) => {
  const link = pack.inside ? `[zip](${direct}) · \`${base}\`` : `[file](${direct})`;
  lines.push(
    `| ${i + 1} | \`${entry.file.replace('/audio/', '')}\` | ${entry.group} | ${entry.duration.toFixed(2)} | ` +
    `${pack.creator} | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | ` +
    `[${pack.pack}](${pack.page}) | ${link} |`
  );
});
if (missing.length) {
  lines.push('');
  lines.push(`**UNATTRIBUTED — do not ship:** ${missing.join(', ')}`);
}
lines.push('');
lines.push(`Library digest (SHA-256 over the shipped MP3s in path order): \`${digest}\``);
lines.push('');
lines.push(`_Generated by \`tools/audio-register.mjs\` on ${new Date().toISOString().slice(0, 10)}. Do not edit this table by hand._`);

const block = lines.join('\n');
const BEGIN = '<!-- BEGIN GENERATED ASSETS -->';
const END = '<!-- END GENERATED ASSETS -->';
let doc = readFileSync(REGISTER, 'utf8');
const start = doc.indexOf(BEGIN);
const end = doc.indexOf(END);
if (start === -1 || end === -1) {
  console.error('markers not found in', REGISTER);
  process.exit(1);
}
writeFileSync(REGISTER, doc.slice(0, start + BEGIN.length) + '\n' + block + '\n' + doc.slice(end));

console.log(`${rows.length} rows, ${(bytes / 1048576).toFixed(2)} MiB, digest ${digest.slice(0, 16)}…`);
if (missing.length) {
  console.error('unattributed assets:', missing.join(', '));
  process.exitCode = 1;
}

if (VERIFY) {
  const urls = rows.map((r) => (r.direct.startsWith('http') && !r.pack.inside ? r.direct : null)).filter(Boolean);
  const unique = [...new Set(urls)];
  let bad = 0;
  for (const url of unique) {
    let status = 0;
    try {
      const res = await fetch(url, { method: 'GET', headers: { Range: 'bytes=0-0' } });
      status = res.status;
    } catch (e) {
      status = -1;
    }
    if (status >= 400 || status === -1) { bad += 1; console.log('BAD', status, url); }
  }
  console.log(`verified ${unique.length} direct links, ${bad} unreachable`);
  if (bad) process.exitCode = 1;
}
