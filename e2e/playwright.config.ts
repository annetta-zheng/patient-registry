import { defineConfig } from "@playwright/test";
import { TEST_DATABASE_URL } from "../server/test/testDatabase.js";

const PORT = 3100;
const baseURL = `http://localhost:${PORT}`;

/**
 * Set by `npm run e2e:docs`: also writes the walkthrough in docs/testing.md, with a screenshot of
 * every step, and takes the README's pictures (readme.screenshots.ts).
 */
const writesDocs = process.env.E2E_DOCS === "true";

export default defineConfig({
  testDir: ".",
  testMatch: writesDocs ? ["*.spec.ts", "*.screenshots.ts"] : "*.spec.ts",
  outputDir: "test-results",
  // Every test resets the one test database, so they run one after another.
  workers: 1,
  fullyParallel: false,
  forbidOnly: Boolean(process.env.CI),
  reporter: writesDocs ? [["list"], ["./docsReporter.ts"]] : "list",
  use: {
    baseURL,
    channel: "chrome",
    viewport: { width: 1280, height: 800 },
    locale: "en-US",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    // Repainting only part of a screen can change a few edge pixels from one run to the next.
    launchOptions: writesDocs ? { args: ["--disable-partial-raster", "--disable-gpu"] } : {},
  },
  webServer: {
    command: "node --import tsx e2e/startServer.ts",
    cwd: "..",
    url: `${baseURL}/api/health`,
    // Never test against a server someone else started: it may use another database.
    reuseExistingServer: false,
    env: {
      NODE_ENV: "production",
      PORT: String(PORT),
      DATABASE_URL: TEST_DATABASE_URL,
      SEED_DEMO_DATA: "false",
    },
  },
});
