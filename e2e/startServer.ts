/**
 * Starts the app for the end-to-end tests: the API serving the built client,
 * as in production. The test database is created and migrated first, because
 * Playwright waits for this server before it runs anything of its own.
 * `playwright.config.ts` sets the port and the database.
 */
import prepareTestDatabase from "../server/test/globalSetup.js";

await prepareTestDatabase();
await import("../server/src/index.js");
