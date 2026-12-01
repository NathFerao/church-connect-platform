#!/usr/bin/env node
// One-command local setup: asks for the details it needs, writes the three env files, installs
// dependencies, prepares the database and starts the backend, website and (optionally) mobile app.
//
//   npm run setup:local                 first run, or after `git pull` (offers to reuse saved answers)
//   npm run setup:local -- --reconfigure    ask every question again
//   npm run start:local                 skip prompts and installs; just start everything
//
// See README.md → "One-command local setup".
'use strict';

const fs = require('fs');
const path = require('path');
const { spawn, spawnSync } = require('child_process');
const lib = require('./lib');
const { ROOT, IS_WINDOWS, c, log, SetupError, ask, confirm, choose, validators } = lib;

const BACKEND = path.join(ROOT, 'backend');
const WEB = path.join(ROOT, 'web-frontend');
const MOBILE = path.join(ROOT, 'mobile-app');
const STATE_FILE = path.join(ROOT, '.local-setup.json');

const API_PORT = 5000;
// The backend's development CORS only allows http://localhost:3000, so the website must use 3000.
const WEB_PORT = 3000;
const METRO_PORT = 8081;
const API_BASE = `http://localhost:${API_PORT}/api/v1`;
const WEB_URL = `http://localhost:${WEB_PORT}`;

// Matches docker-compose.yml.
const DOCKER_DB_URL = 'postgresql://church_admin:John1722@localhost:5432/church_connect?schema=public';
const DOCKER_DB_CONTAINER = 'church_connect_db';

const SEEDED_ACCOUNTS = [
  ['Super admin', 'superadmin@churchconnect.com', 'SuperAdmin@123'],
  ['Church admin', 'admin@gracecommunity.org', 'Admin@123456'],
  ['Leader', 'jane@example.com', 'Member@123'],
  ['Member', 'john@example.com', 'Member@123'],
];

const args = new Set(process.argv.slice(2));
const START_ONLY = args.has('--start');
const RECONFIGURE = args.has('--reconfigure');
const NO_START = args.has('--no-start');
const NO_OPEN = args.has('--no-open');

if (args.has('--help') || args.has('-h')) {
  console.log(`Usage: npm run setup:local [-- options]

  (no options)     Ask for details (or reuse saved ones), install, prepare the database, start everything
  --reconfigure    Ask every question again, even if a previous setup was saved
  --start          Skip questions and installs; start the database and all apps (same as npm run start:local)
  --no-start       Do the setup but don't start the apps
  --no-open        Don't open the website in a browser`);
  process.exit(0);
}

// ── Docker ──────────────────────────────────────────────────────────────────
let composeCmd = null;
function dockerCompose(composeArgs, opts) {
  if (!composeCmd) {
    composeCmd = lib.hasCommand('docker', ['compose', 'version']) ? ['docker', 'compose'] : ['docker-compose'];
  }
  return lib.run(composeCmd[0], [...composeCmd.slice(1), ...composeArgs], opts);
}

function dockerStatus() {
  if (!lib.hasCommand('docker')) return 'missing';
  return lib.run('docker', ['info'], { quiet: true, allowFail: true }).ok ? 'running' : 'stopped';
}

function dbContainerRunning() {
  const r = lib.run('docker', ['ps', '-q', '-f', `name=^${DOCKER_DB_CONTAINER}$`], { quiet: true, allowFail: true });
  return r.ok && r.stdout.trim() !== '';
}

// ── Step: prerequisites ─────────────────────────────────────────────────────
function checkPrerequisites() {
  lib.checkNodeVersion();
  log.ok(`Node.js ${process.versions.node}`);
  if (!lib.hasCommand('npm')) throw new SetupError('npm was not found. It comes with Node.js: https://nodejs.org');
  log.ok('npm');
  const docker = dockerStatus();
  if (docker === 'running') log.ok('Docker (running)');
  else if (docker === 'stopped') log.warn('Docker is installed but not running. Start Docker Desktop to use the bundled database.');
  else log.warn('Docker not found. You can still use a PostgreSQL server installed on this computer.');
  return docker;
}

// ── Step: questions ─────────────────────────────────────────────────────────
async function askDatabase(docker, existing) {
  console.log(`\n  ${c.bold('Database')}`);
  for (;;) {
    const options = [];
    if (docker !== 'missing') options.push({ label: 'Docker: start PostgreSQL in a container', value: 'docker', hint: '(recommended, nothing else to install)' });
    options.push({ label: 'PostgreSQL already installed on this computer (or another server)', value: 'existing' });
    if (docker === 'stopped') options.push({ label: 'I have started Docker Desktop, check again', value: 'retry' });

    const mode = options.length === 1 ? 'existing' : await choose('Where should the database run?', options);
    if (mode === 'retry') {
      docker = dockerStatus();
      if (docker === 'running') log.ok('Docker is running now.');
      else log.warn('Docker still isn\'t responding. Wait until Docker Desktop says it is running, then try again.');
      continue;
    }
    if (mode === 'docker') {
      if (docker !== 'running') {
        log.warn('Docker isn\'t running. Start Docker Desktop first.');
        continue;
      }
      return { dbMode: 'docker', databaseUrl: DOCKER_DB_URL };
    }

    // Existing server: collect the parts and build the URL, so passwords with symbols are encoded correctly.
    let prev = {};
    try {
      const u = new URL(existing.DATABASE_URL || '');
      prev = { host: u.hostname, port: u.port, user: decodeURIComponent(u.username), db: u.pathname.slice(1) };
    } catch { /* no usable previous URL */ }
    log.info(c.dim('The database will be created if it does not exist yet. The user needs permission to create it.'));
    const host = await ask('Host', { def: prev.host || 'localhost' });
    const port = await ask('Port', { def: prev.port || '5432', validate: validators.port });
    const user = await ask('User name', { def: prev.user || 'postgres' });
    const password = await ask('Password', { secret: true });
    const db = await ask('Database name', { def: prev.db || 'church_connect' });
    if (!(await lib.isPortInUse(Number(port), host))) {
      log.warn(`Nothing is answering on ${host}:${port}. Is PostgreSQL running?`);
      if (!(await confirm('Use these details anyway?', false))) continue;
    }
    const auth = password ? `${encodeURIComponent(user)}:${encodeURIComponent(password)}` : encodeURIComponent(user);
    return { dbMode: 'existing', databaseUrl: `postgresql://${auth}@${host}:${port}/${encodeURIComponent(db)}?schema=public` };
  }
}

async function askGoogle(existing) {
  console.log(`\n  ${c.bold('Sign in with Google')} ${c.dim('(optional: email and password login always works)')}`);
  const had = Boolean(existing.GOOGLE_CLIENT_ID);
  if (!(await confirm('Set up Google sign-in?', had))) return { GOOGLE_CLIENT_ID: '', GOOGLE_CLIENT_SECRET: '' };
  log.info(`In Google Cloud Console → APIs & Services → Credentials, the OAuth client needs:`);
  log.info(`  Authorised JavaScript origin: ${c.cyan(WEB_URL)}`);
  log.info(`  Authorised redirect URI:      ${c.cyan(`${API_BASE}/auth/google/callback`)}`);
  log.info(c.dim('Full steps: backend/README.md → Google sign-in. Works on the website only when running locally.'));
  const id = await ask('Google client ID', { def: existing.GOOGLE_CLIENT_ID, required: true });
  const secret = await ask('Google client secret', { def: existing.GOOGLE_CLIENT_SECRET, secret: true, required: true });
  return { GOOGLE_CLIENT_ID: id, GOOGLE_CLIENT_SECRET: secret };
}

async function askEmail(existing) {
  console.log(`\n  ${c.bold('Email for password-reset links')} ${c.dim('(optional)')}`);
  const hadSmtp = Boolean(existing.SMTP_USER);
  const kind = await choose('How should emails be sent?', [
    { label: 'Skip for now', value: 'skip', hint: '(password-reset emails will fail to send)' },
    { label: 'Mailtrap sandbox', value: 'mailtrap', hint: '(catches every email in a test inbox; nothing is really sent)' },
    { label: 'Gmail', value: 'gmail', hint: '(sends real emails; needs a Gmail app password)' },
    { label: 'Another SMTP server', value: 'other' },
  ], hadSmtp ? 3 : 0);

  if (kind === 'skip') return {};
  const from = (def) => ask('"From" address', { def: existing.SMTP_FROM || def });
  if (kind === 'mailtrap') {
    log.info(c.dim('Mailtrap → Email Testing → your inbox → SMTP credentials.'));
    return {
      SMTP_HOST: 'sandbox.smtp.mailtrap.io', SMTP_PORT: '2525', SMTP_SECURE: 'false',
      SMTP_USER: await ask('Mailtrap username', { def: existing.SMTP_USER, required: true }),
      SMTP_PASS: await ask('Mailtrap password', { def: existing.SMTP_PASS, secret: true, required: true }),
      SMTP_FROM: await from('Church Connect <noreply@churchconnect.com>'),
    };
  }
  if (kind === 'gmail') {
    log.info(c.dim('Use an app password (Google Account → Security → 2-Step Verification → App passwords), not your normal password.'));
    const user = await ask('Gmail address', { def: existing.SMTP_USER, required: true, validate: validators.email });
    return {
      SMTP_HOST: 'smtp.gmail.com', SMTP_PORT: '465', SMTP_SECURE: 'true', SMTP_USER: user,
      SMTP_PASS: await ask('Gmail app password', { def: existing.SMTP_PASS, secret: true, required: true }),
      SMTP_FROM: await from(`Church Connect <${user}>`),
    };
  }
  const port = await ask('SMTP port', { def: existing.SMTP_PORT || '587', validate: validators.port });
  return {
    SMTP_HOST: await ask('SMTP host', { def: existing.SMTP_HOST, required: true }),
    SMTP_PORT: port,
    SMTP_SECURE: (await confirm('Use SSL/TLS from the start? (usually yes for port 465, no for 587)', port === '465')) ? 'true' : 'false',
    SMTP_USER: await ask('SMTP username', { def: existing.SMTP_USER }),
    SMTP_PASS: await ask('SMTP password', { def: existing.SMTP_PASS, secret: true }),
    SMTP_FROM: await from('Church Connect <noreply@churchconnect.com>'),
  };
}

async function askMobile(prevState) {
  console.log(`\n  ${c.bold('Mobile app')}`);
  const options = [
    { label: 'A phone with the Expo Go app, on the same Wi-Fi as this computer', value: 'phone' },
    { label: 'Android emulator (from Android Studio)', value: 'android' },
  ];
  if (process.platform === 'darwin') options.push({ label: 'iOS simulator (Xcode)', value: 'ios' });
  options.push({ label: 'Don\'t run the mobile app', value: 'none', hint: '(skips installing its dependencies)' });
  const prevIndex = Math.max(0, options.findIndex((o) => o.value === prevState.mobileTarget));
  const target = await choose('Where will you run it?', options, prevIndex);

  if (target === 'none') return { mobileTarget: 'none', mobileApiUrl: '' };
  if (target === 'android') return { mobileTarget: target, mobileApiUrl: `http://10.0.2.2:${API_PORT}/api/v1` };
  if (target === 'ios') return { mobileTarget: target, mobileApiUrl: API_BASE };

  // Phone: it reaches the API through this computer's LAN address.
  const ips = lib.lanAddresses();
  let ip;
  if (ips.length) {
    const opts = ips.map((a) => ({ label: a.address, value: a.address, hint: `(${a.name}${a.virtual ? ', probably virtual' : ''})` }));
    opts.push({ label: 'Type a different address', value: '' });
    const prevIp = (prevState.mobileApiUrl || '').match(/\/\/([\d.]+):/)?.[1];
    const prevIdx = Math.max(0, opts.findIndex((o) => o.value === prevIp));
    log.info(c.dim('Pick the address of the network your phone is on (usually Wi-Fi).'));
    ip = await choose('This computer\'s network address:', opts, prevIdx);
  }
  if (!ip) ip = await ask('This computer\'s IPv4 address (Windows: ipconfig, macOS: ipconfig getifaddr en0)', { required: true, validate: validators.ipv4 });
  return { mobileTarget: 'phone', mobileApiUrl: `http://${ip}:${API_PORT}/api/v1` };
}

async function askEverything(docker, prevState) {
  const existing = lib.readEnv(path.join(BACKEND, '.env'));
  const db = await askDatabase(docker, existing);

  let redis = false;
  if (db.dbMode === 'docker') {
    console.log(`\n  ${c.bold('Redis')} ${c.dim('(optional cache; the app works the same without it)')}`);
    redis = await confirm('Start Redis in Docker too?', Boolean(prevState.redis));
  }

  console.log(`\n  ${c.bold('Sample data')}`);
  log.info(c.dim('Adds "Grace Community Church" and a login for each role (super admin, church admin, leader, member).'));
  const seed = await confirm('Load sample data?', prevState.seed ?? true);
  if (!seed) log.warn('Without sample data there is no super admin, so nobody can create churches. You can run "npm run prisma:seed" in backend/ later.');

  const google = await askGoogle(existing);
  const email = await askEmail(existing);
  const mobile = await askMobile(prevState);
  return { existing, db, redis, seed, google, email, mobile };
}

// ── Step: env files ─────────────────────────────────────────────────────────
function writeEnvFiles({ existing, db, redis, google, email, mobile }) {
  const keepSecret = existing.JWT_SECRET && !/^change-me/.test(existing.JWT_SECRET) && existing.JWT_SECRET.length >= 32;
  lib.writeEnv(path.join(BACKEND, '.env'), {
    NODE_ENV: 'development',
    PORT: String(API_PORT),
    API_URL: API_BASE,
    FRONTEND_URL: WEB_URL,
    CORS_ORIGIN: WEB_URL,
    DATABASE_URL: db.databaseUrl,
    JWT_SECRET: keepSecret ? existing.JWT_SECRET : lib.randomSecret(),
    ...google,
    ...email,
    REDIS_URL: redis ? 'redis://localhost:6379' : null,
  }, path.join(BACKEND, '.env.example'));
  log.ok('backend/.env');

  lib.writeEnv(path.join(WEB, '.env.local'), { NEXT_PUBLIC_API_BASE: API_BASE }, path.join(WEB, '.env.example'));
  log.ok('web-frontend/.env.local');

  if (mobile.mobileTarget !== 'none') {
    const mobileEnv = path.join(MOBILE, '.env');
    const values = { EXPO_PUBLIC_DEV_API_URL: mobile.mobileApiUrl };
    // The example's placeholder would break the Google button; commented out, the app falls back to the hosted API.
    const current = fs.existsSync(mobileEnv) ? lib.readEnv(mobileEnv) : lib.readEnv(path.join(MOBILE, '.env.example'));
    if (/<your-api>/.test(current.EXPO_PUBLIC_API_URL || '')) values.EXPO_PUBLIC_API_URL = null;
    lib.writeEnv(mobileEnv, values, path.join(MOBILE, '.env.example'));
    log.ok(`mobile-app/.env (API address ${mobile.mobileApiUrl})`);
  }
}

// ── Step: install ───────────────────────────────────────────────────────────
function installDependencies(state) {
  const targets = [['root', ROOT], ['backend', BACKEND], ['web-frontend', WEB]];
  if (state.mobileTarget !== 'none') targets.push(['mobile-app', MOBILE]);
  for (const [name, dir] of targets) {
    log.info(c.bold(`Installing ${name} packages…`));
    lib.run('npm', ['install', '--no-audit', '--no-fund'], { cwd: dir });
    log.ok(`${name} packages installed`);
  }
}

// ── Step: database ──────────────────────────────────────────────────────────
async function startDatabase(state) {
  if (state.dbMode !== 'docker') {
    log.info('Using your own PostgreSQL server (from backend/.env).');
    return;
  }
  if (dockerStatus() !== 'running') throw new SetupError('Docker isn\'t running. Start Docker Desktop and run this again.');
  if (!dbContainerRunning() && (await lib.isPortInUse(5432))) {
    throw new SetupError(
      'Port 5432 is already used by another program (probably a PostgreSQL installed on this computer).\n' +
      '  Stop that program, or run "npm run setup:local -- --reconfigure" and choose "PostgreSQL already installed".'
    );
  }
  const services = ['postgres', ...(state.redis ? ['redis'] : [])];
  dockerCompose(['up', '-d', ...services]);
  log.info('Waiting for PostgreSQL to accept connections…');
  const ready = await lib.waitFor(
    () => lib.run('docker', ['exec', DOCKER_DB_CONTAINER, 'pg_isready', '-U', 'church_admin', '-d', 'church_connect'], { quiet: true, allowFail: true }).ok,
    { timeoutMs: 90000, intervalMs: 1500 }
  );
  if (!ready) throw new SetupError(`PostgreSQL didn't start within 90 seconds. Check: docker logs ${DOCKER_DB_CONTAINER}`);
  log.ok('PostgreSQL is ready');
}

function prepareDatabase(state, { seed }) {
  lib.run('npx', ['prisma', 'generate'], { cwd: BACKEND });
  const migrated = lib.run('npx', ['prisma', 'migrate', 'deploy'], { cwd: BACKEND, allowFail: true });
  if (!migrated.ok) {
    throw new SetupError(
      'Creating the tables failed (see the error above).\n' +
      (state.dbMode === 'existing'
        ? '  Check the database details: run "npm run setup:local -- --reconfigure" to enter them again.'
        : '  Check the database container: docker logs ' + DOCKER_DB_CONTAINER)
    );
  }
  log.ok('Tables are up to date');
  if (seed) {
    lib.run('npm', ['run', 'prisma:seed'], { cwd: BACKEND });
    log.ok('Sample data loaded');
  }
}

// ── Step: start the apps ────────────────────────────────────────────────────
const children = [];
let shuttingDown = false;

function withLocalBin(dir) {
  const key = Object.keys(process.env).find((k) => k.toUpperCase() === 'PATH') || 'PATH';
  return { ...process.env, [key]: path.join(dir, 'node_modules', '.bin') + path.delimiter + process.env[key], FORCE_COLOR: '1' };
}

function binOf(dir, rel, name) {
  const file = path.join(dir, 'node_modules', rel);
  if (!fs.existsSync(file)) throw new SetupError(`${name} isn't installed in ${path.relative(ROOT, dir)}. Run "npm run setup:local" (without --start) first.`);
  return file;
}

/** Starts a long-running app with every output line prefixed by its name. */
function startPrefixed(name, color, dir, script, scriptArgs) {
  const child = spawn(process.execPath, [script, ...scriptArgs], { cwd: dir, env: withLocalBin(dir), stdio: ['ignore', 'pipe', 'pipe'] });
  const prefix = color(`[${name}]`.padEnd(6));
  for (const stream of [child.stdout, child.stderr]) {
    require('readline').createInterface({ input: stream }).on('line', (line) => console.log(`${prefix} ${line}`));
  }
  child.on('exit', (code) => {
    if (!shuttingDown) console.log(`${prefix} ${c.red(`stopped (exit code ${code}). Press Ctrl+C to stop everything.`)}`);
  });
  children.push(child);
  return child;
}

function stopAll(exitCode = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  if (children.length) console.log(`\n${c.dim('Stopping all apps…')}`);
  for (const child of children) {
    if (child.exitCode !== null) continue;
    if (IS_WINDOWS) spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
    else child.kill('SIGTERM');
  }
  // Deferred so an error message thrown right after this still gets printed.
  setTimeout(() => process.exit(exitCode), IS_WINDOWS ? 50 : 500);
}

function openBrowser(url) {
  try {
    const [cmd, cmdArgs] = IS_WINDOWS ? ['cmd', ['/c', 'start', '""', url]] : process.platform === 'darwin' ? ['open', [url]] : ['xdg-open', [url]];
    spawn(cmd, cmdArgs, { stdio: 'ignore', detached: true }).on('error', () => {}).unref();
  } catch { /* no browser available; the URL is printed anyway */ }
}

async function startApps(state) {
  const busy = [];
  for (const [port, what] of [[API_PORT, 'backend'], [WEB_PORT, 'website'], ...(state.mobileTarget !== 'none' ? [[METRO_PORT, 'Expo']] : [])]) {
    if (await lib.isPortInUse(port)) busy.push(`${port} (${what})`);
  }
  if (busy.length) {
    const which = busy.length === 1 ? `Port ${busy[0]} is` : `Ports ${busy.join(', ')} are`;
    throw new SetupError(`${which} already in use. Another copy of the app may still be running: close it and try again.`);
  }

  process.on('SIGINT', () => stopAll(0));
  process.on('SIGTERM', () => stopAll(0));

  const api = startPrefixed('api', c.magenta, BACKEND, binOf(BACKEND, 'nodemon/bin/nodemon.js', 'nodemon'), []);
  const web = startPrefixed('web', c.cyan, WEB, binOf(WEB, 'next/dist/bin/next', 'Next.js'), ['dev', '--port', String(WEB_PORT)]);

  log.info('Waiting for the backend…');
  const apiUp = await lib.waitFor(async () => {
    if (api.exitCode !== null) return true;
    return (await lib.httpStatus(`http://localhost:${API_PORT}/health`)) === 200;
  }, { timeoutMs: 120000 });
  if (!apiUp || api.exitCode !== null) {
    stopAll(1);
    throw new SetupError('The backend did not start. Look at the [api] lines above for the error.');
  }
  log.ok(`Backend is up at ${API_BASE}`);

  log.info('Waiting for the website (the first start compiles it, which can take a minute)…');
  const webUp = await lib.waitFor(async () => {
    if (web.exitCode !== null) return true;
    const status = await lib.httpStatus(`${WEB_URL}/login`, 120000);
    return status > 0 && status < 500;
  }, { timeoutMs: 240000, intervalMs: 2000 });
  if (!webUp || web.exitCode !== null) {
    stopAll(1);
    throw new SetupError('The website did not start. Look at the [web] lines above for the error.');
  }
  log.ok(`Website is up at ${WEB_URL}`);

  printSummary(state);
  if (!NO_OPEN) openBrowser(`${WEB_URL}/login`);

  if (state.mobileTarget !== 'none') {
    const expo = binOf(MOBILE, 'expo/bin/cli', 'Expo');
    // Expo gets the real terminal so its QR code and key shortcuts (a, i, r, s) work.
    const mobile = spawn(process.execPath, [expo, 'start', '--go', '--clear', '--port', String(METRO_PORT)], {
      cwd: MOBILE, env: withLocalBin(MOBILE), stdio: 'inherit',
    });
    children.push(mobile);
    mobile.on('exit', () => stopAll(0));
  }
}

function printSummary(state) {
  const line = c.green('═'.repeat(70));
  console.log(`\n${line}\n  ${c.bold(c.green('Church Connect is running'))}\n${line}`);
  console.log(`  Website:      ${c.cyan(WEB_URL)}`);
  console.log(`  API:          ${c.cyan(API_BASE)}   (health: http://localhost:${API_PORT}/health)`);
  if (state.seed) {
    console.log(`\n  ${c.bold('Sample logins')}`);
    for (const [role, email, password] of SEEDED_ACCOUNTS) console.log(`    ${role.padEnd(13)} ${email.padEnd(30)} ${password}`);
  }
  if (state.mobileTarget === 'phone') {
    const host = state.mobileApiUrl.match(/\/\/([^:/]+)/)[1];
    console.log(`\n  ${c.bold('Mobile app')}: scan the QR code below with Expo Go (Android) or the Camera app (iOS).`);
    console.log(`    The phone must be on the same Wi-Fi. Check it can reach the API: open http://${host}:${API_PORT}/health in the phone's browser.`);
    if (IS_WINDOWS) console.log(`    ${c.yellow('Windows:')} if that page doesn't load, allow Node.js through the firewall (ports ${API_PORT} and ${METRO_PORT}, private networks).`);
  } else if (state.mobileTarget === 'android') {
    console.log(`\n  ${c.bold('Mobile app')}: start the emulator from Android Studio, then press ${c.bold('a')} below.`);
  } else if (state.mobileTarget === 'ios') {
    console.log(`\n  ${c.bold('Mobile app')}: press ${c.bold('i')} below to open the iOS simulator.`);
  }
  console.log(`\n  Stop everything with ${c.bold('Ctrl+C')}. Start again later with ${c.bold('npm run start:local')}.`);
  console.log(`${line}\n`);
}

// ── Main ────────────────────────────────────────────────────────────────────
function loadState() {
  try { return JSON.parse(fs.readFileSync(STATE_FILE, 'utf8')); } catch { return null; }
}

function describeState(s) {
  const mobile = { phone: `phone via ${s.mobileApiUrl}`, android: 'Android emulator', ios: 'iOS simulator', none: 'not used' }[s.mobileTarget];
  return [
    `Database:    ${s.dbMode === 'docker' ? 'Docker container' : 'your own PostgreSQL server'}${s.redis ? ' + Redis' : ''}`,
    `Sample data: ${s.seed ? 'yes' : 'no'}`,
    `Mobile app:  ${mobile}`,
    'Other details (Google sign-in, email) are kept in backend/.env.',
  ];
}

async function main() {
  console.log(c.bold('\nChurch Connect: local setup\n'));
  const saved = loadState();
  const haveEnv = fs.existsSync(path.join(BACKEND, '.env'));

  if (START_ONLY) {
    if (!saved || !haveEnv) throw new SetupError('No saved setup found. Run "npm run setup:local" first.');
    const total = 2;
    log.step(1, total, 'Starting the database');
    await startDatabase(saved);
    lib.run('npx', ['prisma', 'migrate', 'deploy'], { cwd: BACKEND });
    log.step(2, total, 'Starting the apps');
    await startApps(saved);
    return;
  }

  const total = NO_START ? 5 : 6;
  log.step(1, total, 'Checking prerequisites');
  const docker = checkPrerequisites();

  log.step(2, total, 'Configuration');
  let state;
  if (saved && haveEnv && !RECONFIGURE) {
    log.info('Found the settings from your last setup:');
    describeState(saved).forEach((l) => log.info(c.dim(`  ${l}`)));
    if (await confirm('Use these settings?', true)) state = saved;
  }
  if (!state) {
    const answers = await askEverything(docker, saved || {});
    log.step(3, total, 'Writing configuration files');
    writeEnvFiles(answers);
    state = { dbMode: answers.db.dbMode, redis: answers.redis, seed: answers.seed, ...answers.mobile };
    fs.writeFileSync(STATE_FILE, JSON.stringify(state, null, 2) + '\n');
  } else {
    log.step(3, total, 'Writing configuration files');
    log.ok('Keeping the existing .env files');
  }
  lib.closePrompts();

  log.step(4, total, 'Installing dependencies (the first time takes a few minutes)');
  installDependencies(state);

  log.step(5, total, 'Preparing the database');
  await startDatabase(state);
  prepareDatabase(state, { seed: state.seed });

  if (NO_START) {
    console.log(`\n${c.green('Setup complete.')} Start everything with ${c.bold('npm run start:local')}.\n`);
    return;
  }
  log.step(6, total, 'Starting the apps');
  await startApps(state);
}

main().catch((err) => {
  lib.closePrompts();
  if (err instanceof SetupError) {
    console.error(`\n${c.red('Setup stopped:')} ${err.message}\n`);
  } else {
    console.error(err);
  }
  // Stops any apps already started (a no-op if stopAll already ran) and exits with 1.
  process.exitCode = 1;
  stopAll(1);
});
