import pg from "pg";
import { config } from "../src/config.js";
import { migrate } from "../src/db/migrate.js";
import { createPool } from "../src/db/pool.js";
import { TEST_DATABASE_URL } from "./testDatabase.js";

/** Runs once before all test files: creates the test database if needed and migrates it. */
export default async function setup() {
  const url = new URL(TEST_DATABASE_URL);
  const databaseName = url.pathname.slice(1);

  // CREATE DATABASE cannot run inside the database it creates, so connect to the default one.
  const adminUrl = new URL(TEST_DATABASE_URL);
  adminUrl.pathname = "/postgres";
  const admin = new pg.Client({ connectionString: adminUrl.toString() });

  try {
    await admin.connect();
  } catch (error) {
    throw new Error(
      `Could not reach PostgreSQL at ${url.host}. Start it with \`docker compose up -d\` and run the tests again.`,
      { cause: error },
    );
  }

  const existing = await admin.query("SELECT 1 FROM pg_database WHERE datname = $1", [
    databaseName,
  ]);
  if (!existing.rowCount) {
    await admin.query(`CREATE DATABASE "${databaseName.replaceAll('"', '""')}"`);
  }
  await admin.end();

  const db = createPool(TEST_DATABASE_URL);
  await migrate(db, config.migrationsDir);
  await db.end();
}
