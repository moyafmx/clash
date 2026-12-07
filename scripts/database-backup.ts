// Swap a freshly built DuckDB file into place, first copying the current database to a single backup
// (overwritten each time) so the previous state can be restored after a mistaken or faulty rebuild.
import { copyFileSync, existsSync, renameSync, rmSync } from 'node:fs';

/** The Clash database, rebuilt by db:rebuild and read by the sim and check scripts. */
export const DATABASE = 'local-only/nonstop.duckdb';

/** Returns the backup path, or null when there was no current database to back up. */
export function replaceDatabase({ next, target, backup }: { next: string; target: string; backup: string }) {
  let saved: string | null = null;
  if (existsSync(target)) {
    copyFileSync(target, backup);
    // Uncheckpointed changes live in the write-ahead log, so it belongs to the backup too.
    if (existsSync(`${target}.wal`)) copyFileSync(`${target}.wal`, `${backup}.wal`);
    else rmSync(`${backup}.wal`, { force: true });
    saved = backup;
  }
  rmSync(`${target}.wal`, { force: true });
  renameSync(next, target);
  return saved;
}
