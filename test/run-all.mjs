// Comprehensive automated test runner for OUCH!
//
// Runs every script in test/ (except itself) as its own Node process, so one
// test can never hide another's exit code or pollute its module state. Tests
// are split into three groups:
//
//   unit     short checks of pure data, rules, audio maths and models (no Rapier)
//   physics  headless Rapier simulations, level audits and ride harnesses
//   stress   the long stress harnesses (stress-urban, stress-splash, stress-extreme)
//
// Timed-out tests are reported as TIMEOUT and always count as a failure.
// Usage:
//   node test/run-all.mjs                 run every group, unit first
//   node test/run-all.mjs --group unit    only one group (repeatable or comma separated)
//   node test/run-all.mjs --only city,compat
//   node test/run-all.mjs --timeout 120   override the per-test timeout in seconds
//   node test/run-all.mjs --json report.json   also write a machine-readable report
import { spawn } from 'node:child_process';
import { readdirSync, writeFileSync } from 'node:fs';
import { availableParallelism, cpus, totalmem, freemem, platform, arch, release } from 'node:os';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TEST_DIR = path.join(ROOT, 'test');
const SELF = path.basename(fileURLToPath(import.meta.url));

/* ---------------------------------------------------------------- groups */

// Tests that never import Rapier are the fast unit group. Rapier tests are the
// physics group unless named here as long stress harnesses.
const STRESS = new Set(['stress-urban', 'stress-splash', 'stress-extreme']);
// Audits and whole-level harnesses that create a large world many times get a
// longer physics allowance than a single-rule check.
const HEAVY_PHYSICS = new Set([
  'collision-audit', 'clipping-sweep', 'world-audit', 'npc-audit', 'perf-audit',
  'park-attractions', 'lazy-river', 'coaster', 'phase3', 'pool-entry', 'water-play',
  'sim', 'ragdoll', 'rig', 'flyer-rig',
]);

// Whole-level ride simulations and the multi-world pool/flume harnesses can
// take 5-10 minutes on a slow or busy machine, so give them a generous limit.
// Stress harnesses drive the whole game for simulated minutes: 30 minutes.
const DEFAULT_TIMEOUTS = {
  unit: 60_000,
  physics: 300_000,
  physicsHeavy: 900_000,
  stress: 1_800_000,
};

/* ------------------------------------------------------------------- args */

const args = process.argv.slice(2);
const opt = { group: null, only: null, timeout: null, json: null, verbose: false, list: false };
for (let i = 0; i < args.length; i += 1) {
  const a = args[i];
  if (a === '--group' || a === '-g') { opt.group = (args[i + 1] || '').split(',').filter(Boolean); i += 1; }
  else if (a === '--only') { opt.only = new Set((args[i + 1] || '').split(',').filter(Boolean)); i += 1; }
  else if (a === '--timeout' || a === '-t') { opt.timeout = Number(args[i + 1]); i += 1; }
  else if (a === '--json') { opt.json = args[i + 1]; i += 1; }
  else if (a === '--verbose' || a === '-v') opt.verbose = true;
  else if (a === '--list') opt.list = true;
  else if (a === '--help' || a === '-h') {
    console.log('usage: node test/run-all.mjs [--group unit|physics|stress] [--only name,name] [--timeout seconds] [--json report.json] [--verbose] [--list]');
    process.exit(0);
  } else if (!a.startsWith('-')) { opt.only = new Set(a.split(',').filter(Boolean)); }
  else { console.error(`unknown option: ${a}`); process.exit(2); }
}
if (opt.timeout !== null && (!Number.isFinite(opt.timeout) || opt.timeout <= 0)) {
  console.error('--timeout must be a positive number of seconds');
  process.exit(2);
}

/* ------------------------------------------------------------- discovery */

function groupOf(name, source) {
  if (STRESS.has(name)) return 'stress';
  if (!/rapier3d/.test(source)) return 'unit';
  return 'physics';
}

const tests = [];
for (const file of readdirSync(TEST_DIR).filter((f) => f.endsWith('.mjs')).sort()) {
  if (file === SELF || file.startsWith('_')) continue;
  const name = file.replace(/\.mjs$/, '');
  const source = await import('node:fs').then((fs) => fs.readFileSync(path.join(TEST_DIR, file), 'utf8'));
  const group = groupOf(name, source);
  const heavy = group === 'physics' && HEAVY_PHYSICS.has(name);
  const timeout = opt.timeout !== null
    ? opt.timeout * 1000
    : (group === 'unit' ? DEFAULT_TIMEOUTS.unit : group === 'stress' ? DEFAULT_TIMEOUTS.stress : heavy ? DEFAULT_TIMEOUTS.physicsHeavy : DEFAULT_TIMEOUTS.physics);
  tests.push({ name, file, group, heavy, timeout });
}

// Pick what to run. Order is always unit, then physics, then stress; within a
// group tests run alphabetically.
const GROUPS = ['unit', 'physics', 'stress'];
const wantedGroups = opt.group ? new Set(opt.group) : new Set(GROUPS);
for (const g of wantedGroups) if (!GROUPS.includes(g)) { console.error(`unknown group: ${g}`); process.exit(2); }
const selected = tests.filter((t) => wantedGroups.has(t.group) && (!opt.only || opt.only.has(t.name)));
selected.sort((a, b) => GROUPS.indexOf(a.group) - GROUPS.indexOf(b.group) || a.name.localeCompare(b.name));

if (opt.only) {
  const known = new Set(tests.map((t) => t.name));
  for (const n of opt.only) if (!known.has(n)) { console.error(`unknown test: ${n}`); process.exit(2); }
}

if (opt.list) {
  for (const t of selected) console.log(`${t.group.padEnd(7)} ${t.heavy ? 'heavy ' : '      '}${t.name} (timeout ${t.timeout / 1000}s)`);
  process.exit(0);
}

/* ---------------------------------------------------------------- running */

const stripAnsi = (s) => s.replace(/\x1b\[[0-9;]*m/g, '');
const FAIL_RE = /(^\s*FAIL\b)|(\bAssertionError\b)|(^\s*(not ok|FAILED|✗)\b)|(^Error:)|(^[A-Za-z]*Error:)/;

function parseFailures(output) {
  const lines = stripAnsi(output).split(/\r?\n/);
  const out = [];
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (!line.trim()) continue;
    if (/^\s*FAIL\b/.test(line) || /\bAssertionError\b/.test(line) || /^\s*(not ok|FAILED|✗)\b/.test(line) || /Error:/.test(line)) {
      // keep the FAIL line and the next non-empty detail line (assertion values)
      let detail = line.trim();
      if (/^\s*FAIL\b/.test(line)) {
        const next = lines.slice(i + 1).find((l) => l.trim());
        if (next && !/^\s*(at |FAIL\b)/.test(next)) detail += ` -> ${next.trim()}`;
      }
      if (!out.includes(detail)) out.push(detail);
      if (out.length >= 12) break;
    }
  }
  return out;
}

function runOne(t) {
  return new Promise((resolve) => {
    const started = Date.now();
    const child = spawn(process.execPath, [path.join('test', t.file)], {
      cwd: ROOT,
      env: { ...process.env, FORCE_COLOR: '0', NO_COLOR: '1' },
      stdio: ['ignore', 'pipe', 'pipe'],
      detached: process.platform !== 'win32',
    });
    let out = '';
    let err = '';
    let timedOut = false;
    let settled = false;
    const cap = (s, chunk) => (s + chunk).slice(-200_000);
    child.stdout.on('data', (d) => { out = cap(out, d.toString()); });
    child.stderr.on('data', (d) => { err = cap(err, d.toString()); });
    const killTree = () => {
      try {
        if (process.platform !== 'win32' && child.pid) process.kill(-child.pid, 'SIGKILL');
        else child.kill('SIGKILL');
      } catch { try { child.kill('SIGKILL'); } catch { /* gone */ } }
    };
    const timer = setTimeout(() => { timedOut = true; killTree(); }, t.timeout);
    const finish = (code, signal, spawnError) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      const duration = Date.now() - started;
      const combined = `${out}\n${err}`;
      let status;
      if (spawnError) status = 'ERROR';
      else if (timedOut) status = 'TIMEOUT';
      else if (code === 0 && !signal) status = 'PASS';
      else status = 'FAIL';
      const failures = status === 'PASS' ? [] : parseFailures(combined);
      if (status === 'TIMEOUT') failures.unshift(`timed out after ${(t.timeout / 1000).toFixed(0)}s (killed)`);
      if (spawnError) failures.unshift(`could not start: ${spawnError.message}`);
      if (status === 'FAIL' && failures.length === 0) {
        failures.push(signal ? `process killed by signal ${signal} (exit ${code})` : `exited with code ${code} and no FAIL line`);
      }
      const tail = stripAnsi(combined).trim().split(/\r?\n/).slice(-8).join('\n');
      resolve({
        name: t.name, group: t.group, heavy: t.heavy, timeout: t.timeout / 1000,
        status, exitCode: code, signal: signal || null, timedOut, duration,
        failures, tail, output: opt.verbose ? stripAnsi(combined) : undefined,
      });
    };
    child.on('error', (e) => finish(null, null, e));
    child.on('close', (code, signal) => finish(code, signal, null));
  });
}

/* ---------------------------------------------------------------- report */

const fmt = (ms) => ms >= 60_000 ? `${(ms / 60_000).toFixed(1)}m` : `${(ms / 1000).toFixed(1)}s`;
const env = {
  node: process.version,
  platform: `${platform()} ${release()} ${arch()}`,
  cpus: cpus().length,
  availableParallelism: typeof availableParallelism === 'function' ? availableParallelism() : cpus().length,
  memoryGb: Math.round(totalmem() / 1024 ** 3 * 10) / 10,
  freeMemoryGb: Math.round(freemem() / 1024 ** 3 * 10) / 10,
  headless: true,
};
const limitations = [
  'Headless Node: no browser DOM, WebGL canvas, GPU, speaker or touch input. Tests that mention window/document/Web Audio build their own stubs or models.',
  'Visual output, frame rate on a real phone and physical feel of the controls are not covered by this runner; those need a device play session.',
  'Screenshots and manual visual review are not part of the automated checks.',
  'Tests run one at a time, each in its own process, so system load is one test at a time (stress harnesses use several cores themselves).',
];

console.log('OUCH! automated test runner');
console.log(`node ${env.node} on ${env.platform}, ${env.cpus} CPUs, ${env.memoryGb} GB RAM`);
console.log(`selected ${selected.length} test(s): ` + GROUPS.map((g) => `${g} ${selected.filter((t) => t.group === g).length}`).join(', '));
console.log('');

const results = [];
const totals = { PASS: 0, FAIL: 0, TIMEOUT: 0, ERROR: 0 };
const runStarted = Date.now();

let currentGroup = null;
for (const t of selected) {
  if (t.group !== currentGroup) {
    currentGroup = t.group;
    console.log(`--- ${currentGroup } (${selected.filter((x) => x.group === currentGroup).length} tests) ---`);
  }
  process.stdout.write(`[ ... ] ${t.name.padEnd(22)} `);
  const r = await runOne(t);
  results.push(r);
  totals[r.status] = (totals[r.status] || 0) + 1;
  process.stdout.write(`\r[${r.status.padEnd(7)}] ${r.name.padEnd(22)} ${fmt(r.duration).padStart(7)}${r.status === 'TIMEOUT' ? ` (limit ${fmt(r.timeout * 1000)})` : ''}\n`);
  if (r.status === 'PASS' && opt.verbose) {
    if (r.output) console.log(r.output.split('\n').map((l) => `          ${l}`).join('\n'));
  }
  if (r.status !== 'PASS') {
    for (const f of r.failures) console.log(`          ${f}`);
    if (r.tail) console.log(r.tail.split('\n').map((l) => `          | ${l}`).join('\n'));
  }
}

const totalDuration = Date.now() - runStarted;

/* --------------------------------------------------------------- summary */

const failed = results.filter((r) => r.status !== 'PASS');
const slowest = [...results].sort((a, b) => b.duration - a.duration).slice(0, 5);

console.log('');
console.log('==================== SUMMARY ====================');
for (const g of GROUPS) {
  const rs = results.filter((r) => r.group === g);
  if (!rs.length) continue;
  const p = rs.filter((r) => r.status === 'PASS').length;
  const f = rs.filter((r) => r.status === 'FAIL').length;
  const to = rs.filter((r) => r.status === 'TIMEOUT').length;
  const er = rs.filter((r) => r.status === 'ERROR').length;
  const time = rs.reduce((s, r) => s + r.duration, 0);
  console.log(`${g.padEnd(8)} ${String(rs.length).padStart(3)} tests: ${p} passed, ${f} failed, ${to} timed out, ${er} error(s)  (${fmt(time)})`);
}
console.log(`TOTAL    ${String(results.length).padStart(3)} tests: ${totals.PASS || 0} passed, ${totals.FAIL || 0} failed, ${totals.TIMEOUT || 0} timed out, ${totals.ERROR || 0} error(s)  (${fmt(totalDuration)})`);
console.log(`Slowest: ${slowest.map((r) => `${r.name} ${fmt(r.duration)}`).join(', ')}`);

if (failed.length) {
  console.log('');
  console.log('FAILED / TIMED OUT TESTS');
  for (const r of failed) {
    console.log(`- ${r.name} [${r.status}] ${fmt(r.duration)}${r.failures.length ? `: ${r.failures[0]}` : ''}`);
    for (const f of r.failures.slice(1)) console.log(`    ${f}`);
  }
}

console.log('');
console.log('ENVIRONMENT LIMITATIONS');
for (const l of limitations) console.log(`- ${l}`);

if (opt.json) {
  const report = {
    startedAt: new Date(Date.now() - totalDuration).toISOString(),
    durationMs: totalDuration,
    environment: env,
    limitations,
    totals,
    results: results.map(({ output, ...r }) => r),
  };
  writeFileSync(path.resolve(ROOT, opt.json), JSON.stringify(report, null, 2));
  console.log(`\nreport written to ${opt.json}`);
}

// Never turn a timeout or an empty selection into a success.
if (selected.length === 0) { console.error('no tests selected'); process.exit(2); }
const ok = totals.FAIL === 0 && totals.TIMEOUT === 0 && totals.ERROR === 0;
process.exit(ok ? 0 : 1);
