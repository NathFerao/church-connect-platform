// Shared helpers for scripts/setup-local.js and scripts/setup-prod.js.
// Uses only Node's built-in modules so it runs straight after `git clone`, before any `npm install`.
'use strict';

const fs = require('fs');
const path = require('path');
const net = require('net');
const http = require('http');
const crypto = require('crypto');
const readline = require('readline');
const { spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const IS_WINDOWS = process.platform === 'win32';

// ── Output ──────────────────────────────────────────────────────────────────
const useColor = process.stdout.isTTY && !process.env.NO_COLOR;
const paint = (code) => (s) => (useColor ? `\x1b[${code}m${s}\x1b[0m` : String(s));
const c = { bold: paint(1), dim: paint(2), red: paint(31), green: paint(32), yellow: paint(33), cyan: paint(36), magenta: paint(35) };

const log = {
  step: (n, total, msg) => console.log(`\n${c.cyan(`[${n}/${total}]`)} ${c.bold(msg)}`),
  info: (msg) => console.log(`  ${msg}`),
  ok: (msg) => console.log(`  ${c.green('✓')} ${msg}`),
  warn: (msg) => console.log(`  ${c.yellow('!')} ${msg}`),
  error: (msg) => console.error(`  ${c.red('✗')} ${msg}`),
};

class SetupError extends Error {}

// ── Prompts ─────────────────────────────────────────────────────────────────
// One readline interface for the whole run. Input lines are queued, so answers piped in
// (`printf 'a\nb\n' | npm run setup:local`) work as well as typed ones.
let rl = null;
let muted = false;
const queued = [];
const waiting = [];
let inputClosed = false;

function getRl() {
  if (rl) return rl;
  rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: process.stdin.isTTY });
  const write = rl._writeToOutput.bind(rl);
  rl._writeToOutput = (s) => {
    // While reading a secret, echo nothing but the line break.
    if (!muted || s === '\r\n' || s === '\n') write(s);
  };
  rl.on('line', (line) => {
    if (waiting.length) waiting.shift()(line);
    else queued.push(line);
  });
  rl.on('close', () => {
    inputClosed = true;
    while (waiting.length) waiting.shift()(null);
  });
  return rl;
}

function readLine(question, { secret = false } = {}) {
  const r = getRl();
  process.stdout.write(question);
  muted = secret && process.stdin.isTTY;
  return new Promise((resolve) => {
    const done = (line) => {
      muted = false;
      if (line === null) return resolve(null);
      if (!process.stdin.isTTY) process.stdout.write(secret ? '\n' : `${line}\n`);
      resolve(line);
    };
    if (queued.length) done(queued.shift());
    else if (inputClosed) done(null);
    else waiting.push(done);
  });
}

function closePrompts() {
  if (rl) rl.close();
  rl = null;
}

/** Asks for text. Empty input returns `def`. `required` re-asks until something is entered. */
async function ask(label, { def = '', required = false, secret = false, validate } = {}) {
  for (;;) {
    const hint = def && !secret ? c.dim(` [${def}]`) : def && secret ? c.dim(' [keep current]') : '';
    const line = await readLine(`  ${label}${hint}: `, { secret });
    if (line === null) throw new SetupError('Input ended before setup finished.');
    const value = line.trim() || def;
    if (!value && required) {
      log.warn('This value is required.');
      continue;
    }
    const problem = value && validate ? validate(value) : null;
    if (problem) {
      log.warn(problem);
      continue;
    }
    return value;
  }
}

async function confirm(label, def = true) {
  for (;;) {
    const answer = (await ask(`${label} ${c.dim(def ? '(Y/n)' : '(y/N)')}`)).toLowerCase();
    if (!answer) return def;
    if (['y', 'yes'].includes(answer)) return true;
    if (['n', 'no'].includes(answer)) return false;
    log.warn('Please answer y or n.');
  }
}

/** Numbered menu. `options` is [{ label, value, hint? }]. Returns the chosen value. */
async function choose(label, options, defIndex = 0) {
  console.log(`  ${label}`);
  options.forEach((o, i) => console.log(`    ${c.cyan(i + 1)}) ${o.label}${o.hint ? c.dim(`  ${o.hint}`) : ''}`));
  for (;;) {
    const answer = await ask('Choose a number', { def: String(defIndex + 1) });
    const n = Number(answer);
    if (Number.isInteger(n) && n >= 1 && n <= options.length) return options[n - 1].value;
    log.warn(`Enter a number from 1 to ${options.length}.`);
  }
}

// ── Validators ──────────────────────────────────────────────────────────────
const validators = {
  url: (v) => (/^https?:\/\/[^\s/]+/i.test(v) ? null : 'Enter a full URL starting with http:// or https://'),
  httpsUrl: (v) => (/^https:\/\/[^\s/]+/i.test(v) ? null : 'Enter a full URL starting with https://'),
  port: (v) => (/^\d{1,5}$/.test(v) && Number(v) > 0 && Number(v) < 65536 ? null : 'Enter a port number (1-65535).'),
  postgresUrl: (v) => (/^postgres(ql)?:\/\/.+/i.test(v) ? null : 'Enter a connection string starting with postgresql://'),
  email: (v) => (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) ? null : 'Enter an email address.'),
  ipv4: (v) => (/^(\d{1,3}\.){3}\d{1,3}$/.test(v) ? null : 'Enter an IPv4 address such as 192.168.0.35.'),
};

// ── Running commands ────────────────────────────────────────────────────────
/** Runs a command with live output. Throws SetupError when it fails (unless allowFail). */
function run(cmd, args, { cwd = ROOT, env, allowFail = false, quiet = false } = {}) {
  const shown = [cmd, ...args].join(' ');
  if (!quiet) console.log(c.dim(`  $ ${shown}${cwd !== ROOT ? `   (in ${path.relative(ROOT, cwd)})` : ''}`));
  // npm/npx are .cmd shims on Windows, which only start through a shell. Node warns about passing
  // an args array with `shell`, so on Windows the line is built here with each argument quoted.
  const quote = (a) => (/^[\w@%+=:,./\\^-]+$/.test(a) ? a : `"${a.replace(/"/g, '""')}"`);
  const [file, fileArgs] = IS_WINDOWS ? [[cmd, ...args].map(quote).join(' '), []] : [cmd, args];
  const result = spawnSync(file, fileArgs, {
    cwd,
    env: { ...process.env, ...env },
    stdio: quiet ? 'pipe' : 'inherit',
    shell: IS_WINDOWS,
    encoding: 'utf8',
  });
  const ok = result.status === 0;
  if (!ok && !allowFail) throw new SetupError(`Command failed: ${shown}`);
  return { ok, stdout: result.stdout || '', stderr: result.stderr || '' };
}

/** True when `cmd --version` (or the given args) runs successfully. */
function hasCommand(cmd, args = ['--version']) {
  return run(cmd, args, { quiet: true, allowFail: true }).ok;
}

// ── Env files ───────────────────────────────────────────────────────────────
function readEnv(file) {
  const values = {};
  if (!fs.existsSync(file)) return values;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (!m) continue;
    let v = m[2];
    if (/^".*"$/.test(v) || /^'.*'$/.test(v)) v = v.slice(1, -1);
    values[m[1]] = v;
  }
  return values;
}

function formatValue(v) {
  const s = String(v);
  return /[\s#"'<>]/.test(s) ? `"${s.replace(/"/g, '\\"')}"` : s;
}

/**
 * Writes `values` into an env file, keeping its comments and any other variables.
 * A key that exists (even commented out as `# KEY=`) is replaced in place; new keys are appended.
 * When the file doesn't exist it starts from `template` (usually the .env.example).
 * A value of `null` comments the key out.
 */
function writeEnv(file, values, template) {
  let lines;
  if (fs.existsSync(file)) lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
  else if (template && fs.existsSync(template)) lines = fs.readFileSync(template, 'utf8').split(/\r?\n/);
  else lines = [];

  for (const [key, value] of Object.entries(values)) {
    const newLine = value === null ? `# ${key}=` : `${key}=${formatValue(value)}`;
    const active = lines.findIndex((l) => new RegExp(`^\\s*${key}\\s*=`).test(l));
    const commented = lines.findIndex((l) => new RegExp(`^\\s*#\\s*${key}\\s*=`).test(l));
    if (active >= 0) lines[active] = newLine;
    else if (value === null) continue;
    else if (commented >= 0) lines[commented] = newLine;
    else {
      if (lines.length && lines[lines.length - 1] === '') lines.pop();
      lines.push(newLine, '');
    }
  }
  fs.writeFileSync(file, lines.join('\n'));
}

// ── Network ─────────────────────────────────────────────────────────────────
/** True when something already accepts connections on host:port. */
function isPortInUse(port, host = '127.0.0.1') {
  return new Promise((resolve) => {
    const socket = net.connect({ port, host });
    socket.setTimeout(1000);
    socket.once('connect', () => { socket.destroy(); resolve(true); });
    socket.once('timeout', () => { socket.destroy(); resolve(false); });
    socket.once('error', () => resolve(false));
  });
}

function httpStatus(url, timeoutMs = 3000) {
  return new Promise((resolve) => {
    const req = http.get(url, (res) => { res.resume(); resolve(res.statusCode); });
    req.setTimeout(timeoutMs, () => { req.destroy(); resolve(0); });
    req.on('error', () => resolve(0));
  });
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Polls `check` every `intervalMs` until it returns truthy or `timeoutMs` passes. */
async function waitFor(check, { timeoutMs = 60000, intervalMs = 1000 } = {}) {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    if (await check()) return true;
    await sleep(intervalMs);
  }
  return false;
}

/** The machine's private IPv4 addresses, most likely Wi-Fi/Ethernet first. */
function lanAddresses() {
  const os = require('os');
  const found = [];
  for (const [name, addrs] of Object.entries(os.networkInterfaces())) {
    for (const a of addrs || []) {
      if (a.family !== 'IPv4' && a.family !== 4) continue;
      if (a.internal || !/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(a.address)) continue;
      const virtual = /vEthernet|VirtualBox|VMware|WSL|docker|br-|veth|Hyper-V|utun|vbox/i.test(name);
      found.push({ name, address: a.address, virtual });
    }
  }
  return found.sort((a, b) => Number(a.virtual) - Number(b.virtual));
}

function randomSecret(bytes = 48) {
  return crypto.randomBytes(bytes).toString('hex');
}

function checkNodeVersion() {
  const [major, minor] = process.versions.node.split('.').map(Number);
  if (major < 20 || (major === 20 && minor < 9)) {
    throw new SetupError(`Node.js ${process.versions.node} is too old. Install Node.js 20.9 or later (22 LTS recommended): https://nodejs.org`);
  }
}

module.exports = {
  ROOT, IS_WINDOWS, c, log, SetupError,
  ask, confirm, choose, closePrompts, validators,
  run, hasCommand, readEnv, writeEnv,
  isPortInUse, httpStatus, waitFor, sleep, lanAddresses, randomSecret, checkNodeVersion,
};
