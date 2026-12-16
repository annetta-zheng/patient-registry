import fs from "node:fs";
import path from "node:path";
import { withTransaction, type Db } from "./pool.js";

/** Any fixed number: it only has to be the same for every process that migrates this database. */
const MIGRATION_LOCK_ID = 4_242_001;

/**
 * Applies the SQL files in `migrationsDir` that have not run yet, in file-name
 * order. Each file runs in its own transaction and is recorded in
 * `schema_migrations`, so starting the app twice is safe.
 */
export async function migrate(db: Db, migrationsDir: string): Promise<string[]> {
  await db.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      name       text PRIMARY KEY,
      applied_at timestamptz NOT NULL DEFAULT now()
    )
  `);

  const files = fs
    .readdirSync(migrationsDir)
    .filter((file) => file.endsWith(".sql"))
    .sort();

  const applied: string[] = [];
  for (const file of files) {
    const ran = await withTransaction(db, async (client) => {
      // Two processes starting together wait here instead of both running the file.
      await client.query("SELECT pg_advisory_xact_lock($1)", [MIGRATION_LOCK_ID]);

      const existing = await client.query("SELECT 1 FROM schema_migrations WHERE name = $1", [
        file,
      ]);
      if (existing.rowCount) return false;

      await client.query(fs.readFileSync(path.join(migrationsDir, file), "utf8"));
      await client.query("INSERT INTO schema_migrations (name) VALUES ($1)", [file]);
      return true;
    });
    if (ran) applied.push(file);
  }
  return applied;
}
