import { createApp } from "./app.js";
import { config } from "./config.js";
import { migrate } from "./db/migrate.js";
import { createPool } from "./db/pool.js";
import { seedIfEmpty } from "./seed/seedDatabase.js";
import { SeedRepository } from "./seed/seedRepository.js";

/** The migration that creates the patients table, so it runs only on a new database. */
const FIRST_MIGRATION = "001_create_patients_and_addresses.sql";

const db = createPool(config.databaseUrl);

try {
  const applied = await migrate(db, config.migrationsDir);
  if (applied.length > 0) console.log(`Applied migrations: ${applied.join(", ")}`);

  // Only a new database is filled. One that was emptied on purpose stays empty after a restart.
  if (config.seedDemoData && applied.includes(FIRST_MIGRATION)) {
    const seeded = await seedIfEmpty(new SeedRepository(db));
    if (seeded > 0) console.log(`New database: added ${seeded} fictional patients.`);
  }
} catch (error) {
  console.error(
    "Could not prepare the database. Is PostgreSQL running? Start it with `docker compose up -d`.",
  );
  console.error(error);
  process.exit(1);
}

const app = createApp({ db, clientDist: config.isProduction ? config.clientDist : undefined });

const server = app.listen(config.port, () => {
  console.log(`API listening on http://localhost:${config.port}`);
});

function shutDown() {
  server.close(() => {
    void db.end().then(() => process.exit(0));
  });
}
process.on("SIGINT", shutDown);
process.on("SIGTERM", shutDown);
