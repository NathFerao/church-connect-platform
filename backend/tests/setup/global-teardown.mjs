import { execFileSync } from 'node:child_process';
import fs from 'node:fs';

/** Stops and deletes the throwaway PostgreSQL server, if global-setup started one. */
export default async function globalTeardown() {
  const pg = globalThis.__TEST_PG__;
  if (!pg) return;
  try {
    execFileSync(pg.pg_ctl, ['-D', pg.dataDir, '-m', 'fast', '-w', 'stop'], { stdio: 'ignore' });
  } finally {
    fs.rmSync(pg.dataDir, { recursive: true, force: true });
  }
}
