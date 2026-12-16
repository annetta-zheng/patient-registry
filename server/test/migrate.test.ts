import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { config } from "../src/config.js";
import { migrate } from "../src/db/migrate.js";
import { createPool } from "../src/db/pool.js";
import { TEST_DATABASE_URL } from "./testDatabase.js";

const db = createPool(TEST_DATABASE_URL);
let migrationsDir: string;

/** Writes migration files into a scratch folder; the real migrations are untouched. */
function writeMigrations(files: Record<string, string>) {
  for (const [name, sql] of Object.entries(files)) {
    fs.writeFileSync(path.join(migrationsDir, name), sql);
  }
}

async function cleanUp() {
  await db.query("DROP TABLE IF EXISTS migrate_probe");
  await db.query("DELETE FROM schema_migrations WHERE name LIKE '9%_probe_%'");
}

beforeEach(async () => {
  migrationsDir = fs.mkdtempSync(path.join(os.tmpdir(), "migrations-"));
  await cleanUp();
});

afterEach(async () => {
  fs.rmSync(migrationsDir, { recursive: true, force: true });
  await cleanUp();
});

afterAll(async () => {
  await db.end();
});

const CREATE_PROBE = "CREATE TABLE migrate_probe (step text NOT NULL)";

describe("migrate", () => {
  it("has nothing left to apply on a database that is up to date", async () => {
    expect(await migrate(db, config.migrationsDir)).toEqual([]);
  });

  it("applies new .sql files once, in file-name order", async () => {
    writeMigrations({
      "902_probe_second.sql": "INSERT INTO migrate_probe VALUES ('second')",
      "901_probe_first.sql": `${CREATE_PROBE}; INSERT INTO migrate_probe VALUES ('first')`,
      "README.md": "Not a migration.",
    });

    expect(await migrate(db, migrationsDir)).toEqual([
      "901_probe_first.sql",
      "902_probe_second.sql",
    ]);
    expect(await migrate(db, migrationsDir)).toEqual([]);

    const { rows } = await db.query("SELECT step FROM migrate_probe");
    expect(rows.map((row) => row.step)).toEqual(["first", "second"]);
  });

  it("runs each file only once when two servers start together", async () => {
    // The pause keeps the first server inside the file long enough for the second to arrive.
    writeMigrations({
      "901_probe_first.sql": `SELECT pg_sleep(0.2); ${CREATE_PROBE}; INSERT INTO migrate_probe VALUES ('first')`,
    });
    const otherServer = createPool(TEST_DATABASE_URL);

    try {
      const [a, b] = await Promise.all([
        migrate(db, migrationsDir),
        migrate(otherServer, migrationsDir),
      ]);

      expect([...a, ...b]).toEqual(["901_probe_first.sql"]);
      const { rows } = await db.query("SELECT count(*)::int AS n FROM migrate_probe");
      expect(rows[0].n).toBe(1);
    } finally {
      await otherServer.end();
    }
  });

  it("leaves no trace of a file that fails, so it runs again next start", async () => {
    writeMigrations({
      "901_probe_first.sql": `${CREATE_PROBE}; INSERT INTO migrate_probe VALUES (NULL)`,
    });

    await expect(migrate(db, migrationsDir)).rejects.toThrow(/null value/);

    const recorded = await db.query("SELECT 1 FROM schema_migrations WHERE name = $1", [
      "901_probe_first.sql",
    ]);
    const table = await db.query("SELECT to_regclass('migrate_probe') AS name");
    expect(recorded.rowCount).toBe(0);
    expect(table.rows[0].name).toBeNull();
  });
});
