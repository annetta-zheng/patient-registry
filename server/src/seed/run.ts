/** `npm run seed`: replaces everything in the development database with the fictional patients. */
import { config } from "../config.js";
import { databaseAddress, whyNotReset } from "../databaseSafety.js";
import { migrate } from "../db/migrate.js";
import { createPool } from "../db/pool.js";
import { resetAndSeed } from "./seedDatabase.js";
import { SeedRepository } from "./seedRepository.js";

const address = databaseAddress(config.databaseUrl);
const refusal = whyNotReset(config.databaseUrl, process.env);
if (refusal) {
  console.error(`Nothing was deleted from ${address}. ${refusal}`);
  process.exit(1);
}

const db = createPool(config.databaseUrl);
await migrate(db, config.migrationsDir);
const count = await resetAndSeed(new SeedRepository(db));
await db.end();

console.log(`Reset ${address} with ${count} fictional patients.`);
