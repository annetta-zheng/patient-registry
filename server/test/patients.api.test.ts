import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import type { Patient, PatientInput } from "@patient-records/shared";
import { createApp } from "../src/app.js";
import { createPool } from "../src/db/pool.js";
import { TEST_DATABASE_URL } from "./testDatabase.js";

const db = createPool(TEST_DATABASE_URL);
const api = request(createApp({ db }));

const UNKNOWN_ID = "0b9f6c1e-3d2a-4a57-9c1b-7e5f2d8a4c10";

function validPatient(overrides: Partial<PatientInput> = {}): PatientInput {
  return {
    firstName: "Maya",
    middleName: "Elise",
    lastName: "Okafor",
    dateOfBirth: "1988-04-17",
    status: "Active",
    address: {
      line1: "412 Alder St",
      line2: "Apt 3B",
      city: "Portland",
      state: "OR",
      postalCode: "97205",
    },
    ...overrides,
  };
}

async function createPatient(overrides: Partial<PatientInput> = {}): Promise<Patient> {
  const response = await api.post("/api/patients").send(validPatient(overrides)).expect(201);
  return response.body;
}

beforeEach(async () => {
  await db.query("TRUNCATE patients CASCADE");
});

afterAll(async () => {
  await db.end();
});

describe("POST /api/patients", () => {
  it("creates a patient and returns it with server-owned fields", async () => {
    const response = await api.post("/api/patients").send(validPatient()).expect(201);

    expect(response.body).toMatchObject(validPatient());
    expect(response.body.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(response.body.createdAt).toBe(response.body.updatedAt);
    expect(response.headers.location).toBe(`/api/patients/${response.body.id}`);
  });

  it("trims text and stores a blank middle name and address line as null", async () => {
    const response = await api
      .post("/api/patients")
      .send({
        ...validPatient(),
        firstName: "  Maya  ",
        middleName: "   ",
        address: { ...validPatient().address, line2: "" },
      })
      .expect(201);

    expect(response.body.firstName).toBe("Maya");
    expect(response.body.middleName).toBeNull();
    expect(response.body.address.line2).toBeNull();
  });

  it("accepts a patient with no middle name field at all", async () => {
    const { middleName: _omitted, ...withoutMiddleName } = validPatient();

    const response = await api.post("/api/patients").send(withoutMiddleName).expect(201);

    expect(response.body.middleName).toBeNull();
  });

  it("returns the date of birth exactly as sent, with no time zone shift", async () => {
    const created = await createPatient({ dateOfBirth: "2000-01-01" });
    const fetched = await api.get(`/api/patients/${created.id}`).expect(200);

    expect(created.dateOfBirth).toBe("2000-01-01");
    expect(fetched.body.dateOfBirth).toBe("2000-01-01");
  });

  it("rejects invalid fields with one message per field", async () => {
    const response = await api
      .post("/api/patients")
      .send({
        firstName: "",
        lastName: "Okafor",
        dateOfBirth: "2999-01-01",
        status: "Discharged",
        address: { line1: "412 Alder St", city: "Portland", state: "Oregon", postalCode: "9720" },
      })
      .expect(400);

    expect(response.body.error.code).toBe("VALIDATION_ERROR");
    expect(response.body.error.fields).toEqual({
      firstName: "First name is required.",
      dateOfBirth: "Date of birth cannot be in the future.",
      status: "Select a status.",
      "address.state": "Select a state from the list.",
      "address.postalCode": "Enter a 5-digit ZIP code or ZIP+4.",
    });
  });

  it.each(["1988-02-30", "04/17/1988", "1899-12-31"])(
    "rejects the date of birth %j",
    async (dateOfBirth) => {
      const response = await api
        .post("/api/patients")
        .send(validPatient({ dateOfBirth }))
        .expect(400);

      expect(response.body.error.fields).toHaveProperty("dateOfBirth");
    },
  );

  it("creates a patient from first and last name only, as a new Inquiry", async () => {
    const response = await api
      .post("/api/patients")
      .send({ firstName: "Jordan", lastName: "Reyes" })
      .expect(201);

    expect(response.body).toMatchObject({
      firstName: "Jordan",
      middleName: null,
      lastName: "Reyes",
      dateOfBirth: null,
      status: "Inquiry",
      address: { line1: null, line2: null, city: null, state: null, postalCode: null },
    });
  });

  it("saves a ZIP code on its own", async () => {
    const response = await api
      .post("/api/patients")
      .send({ firstName: "Jordan", lastName: "Reyes", address: { postalCode: "97205" } })
      .expect(201);

    expect(response.body.address).toEqual({
      line1: null,
      line2: null,
      city: null,
      state: null,
      postalCode: "97205",
    });
  });

  it("checks format only: an inquiry with ZIP 00000 is accepted", async () => {
    const response = await api
      .post("/api/patients")
      .send({ firstName: "Test", lastName: "Test", address: { postalCode: "00000" } })
      .expect(201);

    expect(response.body.address.postalCode).toBe("00000");
  });

  it("rejects an Active patient with missing details and lists each one", async () => {
    const response = await api
      .post("/api/patients")
      .send({
        firstName: "Jordan",
        lastName: "Reyes",
        status: "Active",
        address: { city: "Portland", postalCode: "97205" },
      })
      .expect(400);

    expect(response.body.error).toEqual({
      code: "VALIDATION_ERROR",
      message: "Some fields are invalid.",
      fields: {
        dateOfBirth: "Date of birth is required for Active status.",
        "address.line1": "Street address is required for Active status.",
        "address.state": "State is required for Active status.",
      },
    });
  });

  it("accepts a complete Active patient", async () => {
    const response = await api.post("/api/patients").send(validPatient()).expect(201);

    expect(response.body.status).toBe("Active");
  });

  it("stores nothing when validation fails", async () => {
    await api
      .post("/api/patients")
      .send(validPatient({ firstName: "" }))
      .expect(400);

    const list = await api.get("/api/patients").expect(200);
    expect(list.body.total).toBe(0);
  });

  it("rejects a body that is not valid JSON", async () => {
    const response = await api
      .post("/api/patients")
      .set("Content-Type", "application/json")
      .send("{ not json")
      .expect(400);

    expect(response.body.error.code).toBe("BAD_REQUEST");
  });

  it("rejects a body that is not an object", async () => {
    const response = await api.post("/api/patients").send([validPatient()]).expect(400);

    expect(response.body.error.code).toBe("BAD_REQUEST");
  });
});

describe("GET /api/patients/:id", () => {
  it("returns the patient", async () => {
    const created = await createPatient();

    const response = await api.get(`/api/patients/${created.id}`).expect(200);

    expect(response.body).toEqual(created);
  });

  it("returns 404 for an unknown id", async () => {
    const response = await api.get(`/api/patients/${UNKNOWN_ID}`).expect(404);

    expect(response.body.error).toEqual({ code: "NOT_FOUND", message: "Patient not found." });
  });

  it("returns 404, not a database error, for an id that is not a UUID", async () => {
    await api.get("/api/patients/not-a-uuid").expect(404);
  });
});

describe("GET /api/patients", () => {
  beforeEach(async () => {
    await createPatient({
      firstName: "Maya",
      middleName: "Elise",
      lastName: "Okafor",
      dateOfBirth: "1988-04-17",
      status: "Active",
    });
    await createPatient({
      firstName: "Daniel",
      middleName: null,
      lastName: "Nguyen",
      dateOfBirth: "1975-11-02",
      status: "Inquiry",
    });
    await createPatient({
      firstName: "Rosa",
      middleName: "Maya",
      lastName: "de Alvarez",
      dateOfBirth: "2001-06-30",
      status: "Churned",
    });
    await createPatient({
      firstName: "Omar",
      middleName: null,
      lastName: "Haddad",
      dateOfBirth: "1960-01-15",
      status: "Onboarding",
    });
  });

  const lastNames = (response: request.Response) =>
    (response.body.data as Patient[]).map((patient) => patient.lastName);

  it("lists patients by last name, ignoring case, with paging totals", async () => {
    const response = await api.get("/api/patients").expect(200);

    expect(lastNames(response)).toEqual(["de Alvarez", "Haddad", "Nguyen", "Okafor"]);
    expect(response.body).toMatchObject({ page: 1, pageSize: 25, total: 4 });
  });

  it("pages through results", async () => {
    const response = await api.get("/api/patients?pageSize=3&page=2").expect(200);

    expect(lastNames(response)).toEqual(["Okafor"]);
    expect(response.body).toMatchObject({ page: 2, pageSize: 3, total: 4 });
  });

  it("searches first, middle and last names without regard to case", async () => {
    const response = await api.get("/api/patients?search=MAYA").expect(200);

    expect(lastNames(response)).toEqual(["de Alvarez", "Okafor"]);
    expect(response.body.total).toBe(2);
  });

  it("requires every search word to match", async () => {
    const response = await api.get("/api/patients?search=maya%20oka").expect(200);

    expect(lastNames(response)).toEqual(["Okafor"]);
  });

  it("finds a patient by full name, in the order typed or as the list writes it", async () => {
    // The last one is the name exactly as the list writes it, with the middle initial.
    for (const search of [
      "Maya Okafor",
      "Maya Elise Okafor",
      "okafor maya",
      "Okafor, Maya",
      "Okafor, Maya E.",
    ]) {
      const response = await api.get("/api/patients").query({ search }).expect(200);
      expect(lastNames(response)).toEqual(["Okafor"]);
    }
  });

  it("counts patients per status, ignoring the status filter", async () => {
    const response = await api.get("/api/patients?status=Active").expect(200);

    expect(response.body.total).toBe(1);
    expect(response.body.statusCounts).toEqual({
      Inquiry: 1,
      Onboarding: 1,
      Active: 1,
      Churned: 1,
    });
  });

  it("counts only the patients that match the search", async () => {
    const response = await api.get("/api/patients?search=maya&status=Inquiry").expect(200);

    expect(response.body.total).toBe(0);
    expect(response.body.statusCounts).toEqual({
      Inquiry: 0,
      Onboarding: 0,
      Active: 1,
      Churned: 1,
    });
  });

  it("treats % and _ in a search as plain characters", async () => {
    const response = await api.get("/api/patients?search=%25").expect(200);

    expect(response.body.total).toBe(0);
  });

  it("filters by status", async () => {
    const response = await api.get("/api/patients?status=Churned").expect(200);

    expect(lastNames(response)).toEqual(["de Alvarez"]);
  });

  it("sorts by date of birth, newest first", async () => {
    const response = await api.get("/api/patients?sort=dateOfBirth&order=desc").expect(200);

    expect(lastNames(response)).toEqual(["de Alvarez", "Okafor", "Nguyen", "Haddad"]);
  });

  it("puts patients without a date of birth last, in either direction", async () => {
    await createPatient({
      firstName: "Ana",
      lastName: "Zuniga",
      dateOfBirth: null,
      status: "Inquiry",
    });

    const ascending = await api.get("/api/patients?sort=dateOfBirth").expect(200);
    const descending = await api.get("/api/patients?sort=dateOfBirth&order=desc").expect(200);

    expect(lastNames(ascending).at(-1)).toBe("Zuniga");
    expect(lastNames(descending).at(-1)).toBe("Zuniga");
  });

  it("sorts by when patients were added, newest first", async () => {
    const response = await api.get("/api/patients?sort=createdAt&order=desc").expect(200);

    expect(lastNames(response)).toEqual(["Haddad", "de Alvarez", "Nguyen", "Okafor"]);
  });

  it("sorts by status in the order of the patient journey", async () => {
    const response = await api.get("/api/patients?sort=status").expect(200);

    expect((response.body.data as Patient[]).map((patient) => patient.status)).toEqual([
      "Inquiry",
      "Onboarding",
      "Active",
      "Churned",
    ]);
  });

  it("rejects unknown query values", async () => {
    const response = await api
      .get("/api/patients?status=Gone&sort=shoeSize&pageSize=5000")
      .expect(400);

    expect(Object.keys(response.body.error.fields).sort()).toEqual(["pageSize", "sort", "status"]);
  });
});

describe("GET /api/patients with tied values", () => {
  const TWINS = 7;

  beforeEach(async () => {
    for (let i = 0; i < TWINS; i++) {
      await createPatient({
        firstName: "Sam",
        middleName: null,
        lastName: "Lee",
        status: "Active",
      });
    }
    await createPatient({ firstName: "Ana", middleName: null, lastName: "Lee", status: "Active" });
    await createPatient({ firstName: "Ben", middleName: null, lastName: "Abe", status: "Active" });
    // Same date of birth, status and timestamps too, so every sort ties on its own field.
    await db.query("UPDATE patients SET created_at = '2026-12-01', updated_at = '2026-12-01'");
  });

  const ids = (response: request.Response) =>
    (response.body.data as Patient[]).map((patient) => patient.id);

  it.each(["lastName", "dateOfBirth", "status", "createdAt", "updatedAt"])(
    "pages through patients sorted by %s with no repeats or gaps",
    async (sort) => {
      for (const order of ["asc", "desc"]) {
        const seen: string[] = [];
        for (let page = 1; page <= 4; page++) {
          const response = await api
            .get("/api/patients")
            .query({ sort, order, page, pageSize: 3 })
            .expect(200);
          seen.push(...ids(response));
        }
        expect(seen).toHaveLength(TWINS + 2);
        expect(new Set(seen).size).toBe(TWINS + 2);
      }
    },
  );

  it("breaks a tie by last name, then first name", async () => {
    const response = await api.get("/api/patients?sort=createdAt&order=desc").expect(200);

    const names = (response.body.data as Patient[]).map((p) => `${p.lastName}, ${p.firstName}`);
    expect(names.slice(0, 3)).toEqual(["Abe, Ben", "Lee, Ana", "Lee, Sam"]);
  });
});

describe("PUT /api/patients/:id", () => {
  it("replaces the patient and its address", async () => {
    const created = await createPatient();
    const changes = validPatient({
      lastName: "Okafor-Reyes",
      status: "Churned",
      address: {
        line1: "9 Birch Rd",
        line2: null,
        city: "Seattle",
        state: "WA",
        postalCode: "98101-1234",
      },
    });

    const response = await api
      .put(`/api/patients/${created.id}`)
      .send({ ...changes, version: created.version })
      .expect(200);

    expect(response.body).toMatchObject(changes);
    expect(response.body.id).toBe(created.id);
    expect(response.body.createdAt).toBe(created.createdAt);
    expect(Date.parse(response.body.updatedAt)).toBeGreaterThan(Date.parse(created.updatedAt));

    const fetched = await api.get(`/api/patients/${created.id}`).expect(200);
    expect(fetched.body).toEqual(response.body);
  });

  it("clears the address when every part is emptied", async () => {
    const created = await createPatient({ status: "Onboarding" });

    const response = await api
      .put(`/api/patients/${created.id}`)
      .send({ ...created, dateOfBirth: null, address: null })
      .expect(200);

    expect(response.body.dateOfBirth).toBeNull();
    expect(response.body.address).toEqual({
      line1: null,
      line2: null,
      city: null,
      state: null,
      postalCode: null,
    });
    const addresses = await db.query("SELECT 1 FROM addresses WHERE patient_id = $1", [created.id]);
    expect(addresses.rowCount).toBe(0);
  });

  it("refuses to make an incomplete patient Active, and keeps them as they were", async () => {
    const created = await createPatient({
      status: "Onboarding",
      address: { line1: null, line2: null, city: "Portland", state: "OR", postalCode: "97205" },
    });

    const response = await api
      .put(`/api/patients/${created.id}`)
      .send({ ...created, status: "Active" })
      .expect(400);

    expect(response.body.error.fields).toEqual({
      "address.line1": "Street address is required for Active status.",
    });
    const fetched = await api.get(`/api/patients/${created.id}`).expect(200);
    expect(fetched.body.status).toBe("Onboarding");
  });

  it("refuses a status change the table does not allow, on the status field", async () => {
    const created = await createPatient({ status: "Churned" });

    for (const request of [
      api.put(`/api/patients/${created.id}`).send({ ...created, status: "Inquiry" }),
      api.patch(`/api/patients/${created.id}`).send({ status: "Inquiry" }),
    ]) {
      const response = await request.expect(400);
      expect(response.body).toEqual({
        error: {
          code: "VALIDATION_ERROR",
          message: "Some fields are invalid.",
          fields: { status: "A Churned patient can only move to Onboarding or Active." },
        },
      });
    }
    const fetched = await api.get(`/api/patients/${created.id}`).expect(200);
    expect(fetched.body).toEqual(created);
  });

  it("refuses a missing status, and does not fall back to Inquiry", async () => {
    const created = await createPatient({ status: "Active" });

    const response = await api
      .put(`/api/patients/${created.id}`)
      .send({ ...created, status: undefined })
      .expect(400);

    expect(response.body.error.fields).toEqual({ status: "Select a status." });
    const fetched = await api.get(`/api/patients/${created.id}`).expect(200);
    expect(fetched.body).toEqual(created);
  });

  it("refuses a save based on an old version with 409, keeping the newer one", async () => {
    const opened = await createPatient({ status: "Onboarding" });
    const changed = await api
      .patch(`/api/patients/${opened.id}`)
      .send({ status: "Active" })
      .expect(200);

    const response = await api
      .put(`/api/patients/${opened.id}`)
      .send({ ...opened, lastName: "Reyes" })
      .expect(409);

    expect(response.body.error).toEqual({
      code: "OUTDATED_VERSION",
      message:
        "This patient was changed after you opened it. Load the latest version and try again.",
    });
    const fetched = await api.get(`/api/patients/${opened.id}`).expect(200);
    expect(fetched.body).toEqual(changed.body);

    // Starting again from the latest version works.
    await api
      .put(`/api/patients/${opened.id}`)
      .send({ ...fetched.body, lastName: "Reyes" })
      .expect(200);
  });

  it("needs the version that was edited", async () => {
    const created = await createPatient();

    const response = await api.put(`/api/patients/${created.id}`).send(validPatient()).expect(400);

    expect(response.body.error.fields).toEqual({
      version: "Send the version that was edited.",
    });
  });

  it("rejects invalid fields and leaves the patient unchanged", async () => {
    const created = await createPatient();

    const response = await api
      .put(`/api/patients/${created.id}`)
      .send({ ...created, lastName: "" })
      .expect(400);

    expect(response.body.error.fields).toEqual({ lastName: "Last name is required." });
    const fetched = await api.get(`/api/patients/${created.id}`).expect(200);
    expect(fetched.body).toEqual(created);
  });

  it("returns 404 for an unknown id", async () => {
    const created = await createPatient();

    await api.put(`/api/patients/${UNKNOWN_ID}`).send(created).expect(404);
  });
});

describe("PATCH /api/patients/:id", () => {
  it("changes only the status, keeping every other field the provider entered", async () => {
    const created = await createPatient({ status: "Onboarding" });

    const response = await api
      .patch(`/api/patients/${created.id}`)
      .send({ status: "Active" })
      .expect(200);

    expect(response.body).toEqual({
      ...created,
      status: "Active",
      // The server's own fields follow the change.
      hasBeenActive: true,
      version: created.version + 1,
      updatedAt: response.body.updatedAt,
    });
  });

  it("refuses any other field, and changes nothing", async () => {
    const created = await createPatient({ status: "Onboarding" });

    const response = await api
      .patch(`/api/patients/${created.id}`)
      .send({ status: "Active", firstName: "Renamed", address: null })
      .expect(400);

    expect(response.body.error.fields).toEqual({
      firstName: "Only the status can be changed here.",
      address: "Only the status can be changed here.",
    });
    const fetched = await api.get(`/api/patients/${created.id}`).expect(200);
    expect(fetched.body).toEqual(created);
  });

  it.each([{}, { status: null }, { status: "Archived" }])(
    "refuses %j, which names no status",
    async (body) => {
      const created = await createPatient();

      const response = await api.patch(`/api/patients/${created.id}`).send(body).expect(400);

      expect(response.body.error.fields).toEqual({ status: "Select a status." });
    },
  );

  it("refuses to make an incomplete patient Active, with one error per missing field", async () => {
    const created = await createPatient({
      status: "Onboarding",
      dateOfBirth: null,
      address: { line1: null, line2: null, city: null, state: null, postalCode: "97205" },
    });

    const response = await api
      .patch(`/api/patients/${created.id}`)
      .send({ status: "Active" })
      .expect(400);

    expect(response.body.error.code).toBe("VALIDATION_ERROR");
    expect(Object.keys(response.body.error.fields)).toEqual([
      "dateOfBirth",
      "address.line1",
      "address.city",
      "address.state",
    ]);
    const fetched = await api.get(`/api/patients/${created.id}`).expect(200);
    expect(fetched.body.status).toBe("Onboarding");
  });

  it("returns 404 for an unknown id", async () => {
    const response = await api
      .patch(`/api/patients/${UNKNOWN_ID}`)
      .send({ status: "Active" })
      .expect(404);

    expect(response.body.error.code).toBe("NOT_FOUND");
    await api.patch("/api/patients/not-a-uuid").send({ status: "Active" }).expect(404);
  });
});

describe("POST /api/patients/duplicate-check", () => {
  const check = (body: object) => api.post("/api/patients/duplicate-check").send(body);
  const matchIds = (response: request.Response) =>
    (response.body.matches as Patient[]).map((patient) => patient.id);

  it("finds a patient with the same name and date of birth, after tidying and in any case", async () => {
    const existing = await createPatient({ lastName: "McDonald", dateOfBirth: "2016-04-17" });

    const response = await check({
      firstName: "  maya ",
      lastName: "MCDONALD",
      dateOfBirth: "2016-04-17",
    }).expect(200);

    expect(matchIds(response)).toEqual([existing.id]);
  });

  it("matches nothing with another date of birth, and does not check without one", async () => {
    await createPatient({ dateOfBirth: "2016-04-17" });

    const otherBirthday = await check({
      firstName: "Maya",
      lastName: "Okafor",
      dateOfBirth: "2016-04-18",
    }).expect(200);
    const noBirthday = await check({ firstName: "Maya", lastName: "Okafor" }).expect(200);

    expect(otherBirthday.body.matches).toEqual([]);
    expect(noBirthday.body.matches).toEqual([]);
  });

  it("does not report the patient being edited as their own duplicate", async () => {
    const existing = await createPatient({ dateOfBirth: "2016-04-17" });

    const response = await check({
      ...validPatient({ dateOfBirth: "2016-04-17" }),
      excludeId: existing.id,
    });

    expect(response.body.matches).toEqual([]);
  });

  it("only warns: a second patient with the same name and date of birth is still saved", async () => {
    const first = await createPatient({ dateOfBirth: "2016-04-17" });
    const second = await createPatient({ dateOfBirth: "2016-04-17" });

    const response = await check(validPatient({ dateOfBirth: "2016-04-17" })).expect(200);

    expect(matchIds(response)).toEqual([first.id, second.id]);
  });

  it("refuses a check without a name, in the shared error format", async () => {
    const response = await check({ lastName: "Okafor", dateOfBirth: "2016-04-17" }).expect(400);

    expect(response.body.error.code).toBe("VALIDATION_ERROR");
    expect(Object.keys(response.body.error.fields)).toEqual(["firstName"]);
  });
});

describe("DELETE /api/patients/:id", () => {
  it("deletes an Inquiry and its address", async () => {
    const created = await createPatient({ status: "Inquiry" });

    await api.delete(`/api/patients/${created.id}`).expect(204);

    await api.get(`/api/patients/${created.id}`).expect(404);
    const addresses = await db.query("SELECT 1 FROM addresses WHERE patient_id = $1", [created.id]);
    expect(addresses.rowCount).toBe(0);
  });

  it.each(["Onboarding", "Active", "Churned"] as const)(
    "refuses to delete a patient who is %s, with 409",
    async (status) => {
      const created = await createPatient({ status });

      const response = await api.delete(`/api/patients/${created.id}`).expect(409);

      // The wording is tested once, with the shared delete rule (shared/test/statusRules.test.ts).
      expect(response.body.error.code).toBe("CONFLICT");
      await api.get(`/api/patients/${created.id}`).expect(200);
    },
  );

  it("refuses to delete an Inquiry who was once Active, with 409, and says why", async () => {
    const created = await createPatient({ status: "Active" });
    await api.patch(`/api/patients/${created.id}`).send({ status: "Onboarding" }).expect(200);
    const inquiry = await api
      .patch(`/api/patients/${created.id}`)
      .send({ status: "Inquiry" })
      .expect(200);
    expect(inquiry.body).toMatchObject({ status: "Inquiry", hasBeenActive: true });

    const response = await api.delete(`/api/patients/${created.id}`).expect(409);

    expect(response.body.error).toMatchObject({
      code: "CONFLICT",
      message: expect.stringMatching(/has been Active/),
    });
    await api.get(`/api/patients/${created.id}`).expect(200);
  });

  it("returns 404 for an unknown id", async () => {
    await api.delete(`/api/patients/${UNKNOWN_ID}`).expect(404);
  });
});

describe("GET /api/zip-codes/:zip", () => {
  it("returns the city and state for a ZIP code", async () => {
    const response = await api.get("/api/zip-codes/97205").expect(200);

    expect(response.body).toEqual({ postalCode: "97205", city: "Portland", state: "OR" });
  });

  it("accepts a ZIP+4 and answers with its five-digit ZIP code", async () => {
    const response = await api.get("/api/zip-codes/97205-1234").expect(200);

    expect(response.body).toEqual({ postalCode: "97205", city: "Portland", state: "OR" });
  });

  it.each(["00000", "9720", "97205-12", "abcde", "00601"])(
    "returns 404 with its own code for %s",
    async (zip) => {
      // 00601 is in Puerto Rico, which the address form does not accept.
      const response = await api.get(`/api/zip-codes/${zip}`).expect(404);

      expect(response.body.error.code).toBe("ZIP_CODE_NOT_FOUND");
    },
  );
});

describe("other routes", () => {
  it("reports health", async () => {
    const response = await api.get("/api/health").expect(200);

    expect(response.body).toEqual({ status: "ok" });
  });

  it("returns a JSON 404 for an unknown API route", async () => {
    const response = await api.get("/api/appointments").expect(404);

    expect(response.body.error.code).toBe("NOT_FOUND");
  });
});
