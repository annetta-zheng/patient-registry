import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { PATIENT_STATUSES } from "@patient-records/shared";
import { createPool } from "../src/db/pool.js";
import { PatientRepository } from "../src/patients/patientRepository.js";
import { loadSeedPatients, resetAndSeed, seedIfEmpty } from "../src/seed/seedDatabase.js";
import { SeedRepository } from "../src/seed/seedRepository.js";
import { lookUpZipCode } from "../src/zipCodes/zipCodeLookup.js";
import { TEST_DATABASE_URL } from "./testDatabase.js";

const db = createPool(TEST_DATABASE_URL);
const patients = new PatientRepository(db);
const seedStore = new SeedRepository(db);

const insertPatient = (status: string, dateOfBirth = "1988-04-17") =>
  db.query(
    `INSERT INTO patients (first_name, last_name, date_of_birth, status)
     VALUES ('Maya', 'Okafor', $2, $1) RETURNING id`,
    [status, dateOfBirth],
  );

beforeEach(async () => {
  await db.query("TRUNCATE patients CASCADE");
});

afterAll(async () => {
  await db.end();
});

describe("the patient_status enum", () => {
  it("has the statuses of the shared package, in the same order", async () => {
    const { rows } = await db.query<{ status: string }>(
      "SELECT unnest(enum_range(NULL::patient_status))::text AS status",
    );

    expect(rows.map((row) => row.status)).toEqual(PATIENT_STATUSES);
  });
});

describe("database constraints", () => {
  // These bypass the API on purpose: the database must refuse bad rows by itself.

  it("refuses a status outside the enum", async () => {
    await expect(insertPatient("Discharged")).rejects.toThrow(/invalid input value for enum/);
  });

  it("refuses a date of birth before 1900", async () => {
    await expect(insertPatient("Active", "1850-01-01")).rejects.toThrow(/check constraint/);
  });

  it("refuses a second address for the same patient", async () => {
    const { rows } = await insertPatient("Active");
    const insertAddress = () =>
      db.query(
        `INSERT INTO addresses (patient_id, line1, city, state, postal_code)
         VALUES ($1, '412 Alder St', 'Portland', 'OR', '97205')`,
        [rows[0].id],
      );

    await insertAddress();
    await expect(insertAddress()).rejects.toThrow(/unique constraint/);
  });

  it("allows a patient with no date of birth", async () => {
    await expect(
      db.query(
        "INSERT INTO patients (first_name, last_name, status) VALUES ('Jordan', 'Reyes', 'Inquiry')",
      ),
    ).resolves.toBeDefined();
  });

  it("refuses an address row with nothing in it", async () => {
    const { rows } = await insertPatient("Inquiry");

    await expect(
      db.query("INSERT INTO addresses (patient_id) VALUES ($1)", [rows[0].id]),
    ).rejects.toThrow(/addresses_not_empty/);
  });

  it("refuses a malformed ZIP code", async () => {
    const { rows } = await insertPatient("Active");

    await expect(
      db.query(
        `INSERT INTO addresses (patient_id, line1, city, state, postal_code)
         VALUES ($1, '412 Alder St', 'Portland', 'OR', '9720')`,
        [rows[0].id],
      ),
    ).rejects.toThrow(/check constraint/);
  });
});

describe("repository", () => {
  it("rolls back the patient when its address cannot be stored", async () => {
    const valid = loadSeedPatients().find((seed) => seed.input.status === "Active")!.input;
    // Cast past the types to simulate a bug that lets a bad state reach the database.
    const invalid = { ...valid, address: { ...valid.address, state: "Oregon" as "OR" } };

    await expect(patients.create(invalid)).rejects.toThrow();

    expect(await seedStore.count()).toBe(0);
  });
});

describe("seed data", () => {
  it("is valid and loads only into an empty database", async () => {
    const seedPatients = loadSeedPatients();
    expect(seedPatients.length).toBeGreaterThanOrEqual(25);

    expect(await seedIfEmpty(seedStore)).toBe(seedPatients.length);
    expect(await seedIfEmpty(seedStore)).toBe(0);
    expect(await seedStore.count()).toBe(seedPatients.length);
  });

  it("replaces every existing patient when reset (npm run seed)", async () => {
    const { rows } = await insertPatient("Active");

    expect(await resetAndSeed(seedStore)).toBe(loadSeedPatients().length);
    expect(await patients.findById(rows[0].id)).toBeNull();
    expect(await seedStore.count()).toBe(loadSeedPatients().length);
  });

  it("covers every status, with most patients Active", () => {
    const statuses = loadSeedPatients().map((seed) => seed.input.status);
    const active = statuses.filter((status) => status === "Active").length;

    expect([...new Set(statuses)].sort()).toEqual(["Active", "Churned", "Inquiry", "Onboarding"]);
    expect(active).toBeGreaterThan(statuses.length / 2);
  });

  it("dates every patient in the past few months, never in the future", () => {
    const now = new Date(2026, 11, 15, 9, 0);
    const createdAt = loadSeedPatients(now).map((seed) => seed.createdAt.getTime());
    const twelveWeeksAgo = now.getTime() - 12 * 7 * 24 * 60 * 60 * 1000;

    expect(Math.max(...createdAt)).toBeLessThanOrEqual(now.getTime());
    expect(Math.min(...createdAt)).toBeGreaterThanOrEqual(twelveWeeksAgo - 24 * 60 * 60 * 1000);
  });

  it("keeps to one state, and every city and state agree with the ZIP lookup", () => {
    const addresses = loadSeedPatients().map((seed) => seed.input.address);
    const placed = addresses.filter((address) => address.city || address.state);

    expect(new Set(placed.map((address) => address.state))).toEqual(new Set(["CA"]));
    for (const { city, state, postalCode } of placed) {
      expect(lookUpZipCode(postalCode ?? "")).toMatchObject({ city, state });
    }
  });
});
