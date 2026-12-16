import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { z } from "zod";
import { calculateAge, getMissingFields, type Patient } from "@patient-records/shared";
import { createApp } from "../src/app.js";
import { createPool } from "../src/db/pool.js";
import seedFile from "../src/seed/patients.json" with { type: "json" };
import { seedIfEmpty } from "../src/seed/seedDatabase.js";
import { SeedRepository } from "../src/seed/seedRepository.js";
import { lookUpZipCode } from "../src/zipCodes/zipCodeLookup.js";
import messyInputsFile from "./messy-inputs.json" with { type: "json" };
import { TEST_DATABASE_URL } from "./testDatabase.js";

/**
 * Messy inputs a practice really receives, each sent to the API on top of the
 * seeded roster. Accepted ones must be stored as expected; refused ones must
 * leave the database exactly as it was.
 */

const GROUPS = ["missing", "repaired", "unusual-valid", "rejected", "corrupted"] as const;

const messyInputSchema = z.object({
  id: z.string(),
  group: z.enum(GROUPS),
  label: z.string(),
  request: z.object({
    method: z.literal("POST"),
    path: z.string(),
    /** The JSON body, sent as is. */
    body: z.unknown().optional(),
    /** A body that is not valid JSON, sent as text. */
    rawBody: z.string().optional(),
  }),
  expect: z.union([
    z.object({
      status: z.literal(201),
      stored: z.record(z.string(), z.unknown()),
      /** What the record still needs before it can be Active, by the shared rule. */
      missingForActive: z.array(z.string()).optional(),
      /** How many existing patients the form's duplicate check reports before the save. */
      possibleDuplicates: z.number().optional(),
      /** How many patients share this name and date of birth afterwards. */
      sameNameAndDateOfBirth: z.number().optional(),
      /** A junk ZIP code that the lookup does not place in the practice's area. */
      placeholderZip: z.boolean().optional(),
      /** The status a DELETE of the new record must get: junk inquiries can be removed. */
      thenDelete: z.literal(204).optional(),
    }),
    z.object({
      status: z.literal(400),
      code: z.enum(["VALIDATION_ERROR", "BAD_REQUEST"]),
      fields: z.array(z.string()),
    }),
  ]),
});

const fixture = z
  .object({ referenceDate: z.string(), cases: z.array(messyInputSchema) })
  .parse(messyInputsFile);

const db = createPool(TEST_DATABASE_URL);
const api = request(createApp({ db }));

const patientCount = async () =>
  (await db.query<{ n: number }>("SELECT count(*)::int AS n FROM patients")).rows[0]!.n;

function send({ method, path, body, rawBody }: z.infer<typeof messyInputSchema>["request"]) {
  const call = api[method === "POST" ? "post" : "put"](path).set(
    "Content-Type",
    "application/json",
  );
  return call.send(rawBody ?? JSON.stringify(body));
}

const withoutServerFields = ({
  id: _id,
  version: _v,
  hasBeenActive: _h,
  createdAt: _c,
  updatedAt: _u,
  ...input
}: Patient) => input;

beforeAll(async () => {
  await db.query("TRUNCATE patients CASCADE");
  await seedIfEmpty(new SeedRepository(db));
});

afterAll(async () => {
  await db.query("TRUNCATE patients CASCADE");
  await db.end();
});

describe("messy inputs", () => {
  it.each(fixture.cases.map((entry) => [entry.id, entry] as const))("%s", async (_id, entry) => {
    const countBefore = await patientCount();
    if (entry.expect.status === 201) {
      // The form asks first; a possible duplicate is only a warning.
      const check = await api
        .post("/api/patients/duplicate-check")
        .send(entry.request.body as object)
        .expect(200);
      expect(check.body.matches).toHaveLength(entry.expect.possibleDuplicates ?? 0);
    }

    const response = await send(entry.request);

    expect(response.status).toBe(entry.expect.status);
    if (entry.expect.status === 201) {
      const created = response.body as Patient;
      try {
        // Read back exactly what was stored, not only what the create returned.
        const readBack = await api.get(`/api/patients/${created.id}`).expect(200);
        expect(readBack.body).toEqual(created);
        expect(withoutServerFields(readBack.body)).toEqual(entry.expect.stored);
        expect(await patientCount()).toBe(countBefore + 1);

        if (entry.expect.missingForActive) {
          const missing = getMissingFields(readBack.body, "Active").map((field) => field.path);
          expect(missing).toEqual(entry.expect.missingForActive);
        }
        if (entry.expect.sameNameAndDateOfBirth) {
          const { rows } = await db.query(
            `SELECT 1 FROM patients WHERE first_name = $1 AND last_name = $2 AND date_of_birth = $3`,
            [created.firstName, created.lastName, created.dateOfBirth],
          );
          expect(rows).toHaveLength(entry.expect.sameNameAndDateOfBirth);
        }
        if (entry.expect.thenDelete) {
          await api.delete(`/api/patients/${created.id}`).expect(entry.expect.thenDelete);
          await api.get(`/api/patients/${created.id}`).expect(404);
        }
      } finally {
        await db.query("DELETE FROM patients WHERE id = $1", [created.id]);
      }
    } else {
      expect(response.body.error.code).toBe(entry.expect.code);
      // Each refused field has a message; its wording is tested once, in the shared package.
      const fields = (response.body.error.fields ?? {}) as Record<string, string>;
      expect(Object.keys(fields).sort()).toEqual([...entry.expect.fields].sort());
      for (const message of Object.values(fields)) expect(message).not.toBe("");
      // A refused record never reaches the database.
      expect(await patientCount()).toBe(countBefore);
    }

    // Whatever was sent, the list still works.
    const list = await api.get("/api/patients").expect(200);
    expect(list.body.total).toBe(await patientCount());
  });
});

describe("the messy inputs fixture", () => {
  const { cases } = fixture;

  it("has 30 cases with unique ids, in five groups of 5, 5, 8, 9 and 3", () => {
    expect(cases).toHaveLength(30);
    expect(new Set(cases.map((entry) => entry.id)).size).toBe(30);
    expect(GROUPS.map((group) => cases.filter((entry) => entry.group === group).length)).toEqual([
      5, 5, 8, 9, 3,
    ]);
  });

  it("uses children's dates of birth and Los Angeles-area addresses that agree with the ZIP lookup", () => {
    const today = fixture.referenceDate;
    for (const { request, expect: expected } of cases) {
      const body = (request.body ?? {}) as Record<string, unknown>;
      const refused = expected.status === 400 ? expected.fields : [];

      if (typeof body.dateOfBirth === "string" && !refused.includes("dateOfBirth")) {
        expect(calculateAge(body.dateOfBirth, today)).toBeLessThanOrEqual(16);
      }

      const address = body.address;
      if (typeof address !== "object" || address === null) continue;
      const { city, state, postalCode } = address as Record<string, string | undefined>;
      expect(postalCode, "every address in the fixture has a ZIP code").toBeDefined();
      if (refused.some((field) => field.startsWith("address.postalCode"))) continue;

      const match = lookUpZipCode(postalCode!.trim());
      if (expected.status === 201 && expected.placeholderZip) {
        expect(["Los Angeles", "Long Beach", "Anaheim"]).not.toContain(match?.city);
        continue;
      }
      expect(["Los Angeles", "Long Beach", "Anaheim"]).toContain(match?.city);
      if (city) expect(city).toBe(match?.city);
      if (state && !refused.includes("address.state"))
        expect(state.toUpperCase()).toBe(match?.state);
    }
  });

  it("keeps junk out of the roster: no patient there shares a name with a junk case", () => {
    const rosterNames = new Set(
      seedFile.patients.map(({ patient }) => `${patient.firstName} ${patient.lastName}`),
    );
    const junk = cases.filter(
      (entry) => entry.expect.status === 201 && entry.expect.placeholderZip,
    );

    expect(junk).toHaveLength(2);
    for (const entry of junk) {
      const { firstName, lastName } = entry.request.body as Record<string, string>;
      expect(rosterNames.has(`${firstName} ${lastName}`)).toBe(false);
    }
  });

  it("repeats the first Active patient in the roster for the duplicate case", () => {
    const firstActive = seedFile.patients.find((seed) => seed.patient.status === "Active")!.patient;
    const duplicate = cases.find((entry) => entry.id === "16-same-as-roster-patient")!;

    expect(duplicate.request.body).toMatchObject({
      firstName: firstActive.firstName,
      lastName: firstActive.lastName,
      dateOfBirth: firstActive.dateOfBirth,
    });
  });
});
