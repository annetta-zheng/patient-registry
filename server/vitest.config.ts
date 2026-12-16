import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    globalSetup: "./test/globalSetup.ts",
    // Test files share one test database, so they run one after another.
    fileParallelism: false,
  },
});
