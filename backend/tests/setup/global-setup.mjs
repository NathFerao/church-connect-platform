/**
 * Runs once before all test files.
 *
 * Gives the tests a clean, fully migrated PostgreSQL database:
 *  - If TEST_DATABASE_URL is set, that database is used (it is WIPED, so its
 *    name must contain "test").
 *  - Otherwise a throwaway PostgreSQL server is started from the
 *    `embedded-postgres` npm package in a temp folder. No Docker or local
 *    install needed. It is stopped and deleted in global-teardown.mjs.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const backendDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const DB_NAME = 'church_connect_test';

const freePort = () =>
  new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
  });

async function startEmbeddedPostgres() {
  const { default: EmbeddedPostgres } = await import('embedded-postgres');
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'church-connect-test-pg-'));
  const port = await freePort();
  const user = 'postgres';
  const password = 'postgres';

  const pg = new EmbeddedPostgres({
    databaseDir: dataDir,
    user,
    password,
    port,
    persistent: false,
    onLog: () => {},
    onError: () => {},
  });

  // initdb via the library (handles the password file on every platform).
  await pg.initialise();

  // Start with pg_ctl rather than pg.start(): on Windows, postgres.exe refuses
  // to run from an administrator account, and pg_ctl drops those privileges.
  const { pg_ctl } = await getBinaries();
  execFileSync(
    pg_ctl,
    ['-D', dataDir, '-o', `-p ${port} -h 127.0.0.1`, '-l', path.join(dataDir, 'server.log'), '-w', 'start'],
    { stdio: 'ignore' }
  );

  globalThis.__TEST_PG__ = { pg_ctl, dataDir };
  return `postgresql://${user}:${password}@127.0.0.1:${port}/${DB_NAME}?schema=public`;
}

async function getBinaries() {
  const platform = os.platform() === 'win32' ? 'windows' : os.platform();
  return import(`@embedded-postgres/${platform}-${os.arch()}`);
}

export default async function globalSetup() {
  process.env.TZ = 'UTC';

  let databaseUrl = process.env.TEST_DATABASE_URL;
  if (databaseUrl) {
    const dbName = new URL(databaseUrl).pathname.slice(1);
    if (!/test/i.test(dbName)) {
      throw new Error(
        `TEST_DATABASE_URL points at database "${dbName}". The tests wipe it, so its name must contain "test".`
      );
    }
  } else {
    databaseUrl = await startEmbeddedPostgres();
  }

  // Create the database if needed, drop everything in it and apply all migrations.
  execFileSync(
    process.execPath,
    [path.join(backendDir, 'node_modules', 'prisma', 'build', 'index.js'), 'migrate', 'reset', '--force', '--skip-seed', '--skip-generate'],
    { cwd: backendDir, env: { ...process.env, DATABASE_URL: databaseUrl }, stdio: 'pipe' }
  );

  // Read by tests/setup/env.ts in every test file.
  process.env.DATABASE_URL = databaseUrl;
  process.env.__TEST_DATABASE_READY__ = '1';
}
