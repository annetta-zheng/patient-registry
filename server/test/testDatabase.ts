import { config } from "../src/config.js";
import { databaseAddress, whyNotTestDatabase } from "../src/databaseSafety.js";

/** Tests use their own database so they never touch development data. */
export const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL || "postgres://patients:patients@localhost:5432/patients_test";

const refusal = whyNotTestDatabase(TEST_DATABASE_URL, config.developmentDatabaseUrl, process.env);
if (refusal) {
  throw new Error(
    `The tests empty their database, so TEST_DATABASE_URL cannot be ${databaseAddress(TEST_DATABASE_URL)}. ${refusal}`,
  );
}
