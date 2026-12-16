import { describe, expect, it } from "vitest";
import { databaseAddress, whyNotReset, whyNotTestDatabase } from "../src/databaseSafety.js";

const DEV = "postgres://patients:patients@localhost:5432/patients";
const PROD = "postgres://app:secret@db.example.com/patients";
const TEST = "postgres://patients:patients@localhost:5432/patients_test";

describe("databaseAddress", () => {
  it("ignores the user, and fills in the default port and local host", () => {
    expect(databaseAddress("postgres://someone:else@127.0.0.1/patients")).toBe(
      databaseAddress(DEV),
    );
    expect(databaseAddress(PROD)).toBe("db.example.com:5432/patients");
  });
});

describe("npm run seed", () => {
  it("may reset the development database", () => {
    expect(whyNotReset(DEV, {})).toBeNull();
    expect(whyNotReset(DEV, { DATABASE_URL: "", DATABASE_URL_PROD: PROD })).toBeNull();
  });

  it.each([
    ["in production", { NODE_ENV: "production" }, /NODE_ENV/],
    ["when DATABASE_URL decides the database", { DATABASE_URL: PROD }, /DATABASE_URL is set/],
    ["when development points at production", { DATABASE_URL_PROD: DEV }, /same database/],
  ])("refuses %s", (_when, env, reason) => {
    expect(whyNotReset(DEV, env)).toMatch(reason);
  });
});

describe("the test database", () => {
  it("may be one of its own with test in its name", () => {
    expect(whyNotTestDatabase(TEST, DEV, { DATABASE_URL_PROD: PROD })).toBeNull();
  });

  it.each([
    ["the development database", TEST, TEST, {}, /development/],
    ["the production database", TEST, DEV, { DATABASE_URL_PROD: TEST }, /production/],
    ["a database not named as a test", `${DEV}_latest`, DEV, {}, /must contain the word "test"/],
  ])("refuses %s", (_what, url, developmentUrl, env, reason) => {
    expect(whyNotTestDatabase(url, developmentUrl, env)).toMatch(reason);
  });
});
