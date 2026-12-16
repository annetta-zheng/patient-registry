import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  decideDelete,
  PATIENT_STATUSES,
  setsHasBeenActive,
  type Patient,
  type PatientInput,
  type PatientStatus,
} from "@patient-records/shared";
import { createPool } from "../src/db/pool.js";
import { PatientRepository } from "../src/patients/patientRepository.js";
import { createPatientService } from "../src/patients/patientService.js";
import { TEST_DATABASE_URL } from "./testDatabase.js";

const db = createPool(TEST_DATABASE_URL);
const repository = new PatientRepository(db);
const patientService = createPatientService(repository);

const UNKNOWN_ID = "0b9f6c1e-3d2a-4a57-9c1b-7e5f2d8a4c10";

const complete: PatientInput = {
  firstName: "Maya",
  middleName: null,
  lastName: "Okafor",
  dateOfBirth: "2016-04-17",
  status: "Onboarding",
  address: {
    line1: "412 Alder St",
    line2: null,
    city: "Long Beach",
    state: "CA",
    postalCode: "90802",
  },
};

/** A new inquiry: a name and a ZIP code, nothing else yet. */
const inquiry: PatientInput = {
  ...complete,
  dateOfBirth: null,
  status: "Inquiry",
  address: { line1: null, line2: null, city: null, state: null, postalCode: "90802" },
};

/** Stores a patient as the service would, without going through its checks. */
async function stored(input: PatientInput): Promise<Patient> {
  return repository.create({ ...input, hasBeenActive: setsHasBeenActive(input.status, true) });
}

beforeEach(async () => {
  await db.query("TRUNCATE patients CASCADE");
});

afterAll(async () => {
  await db.end();
});

describe("the Active rule", () => {
  it("refuses to create an Active patient without a date of birth and full address", async () => {
    const result = await patientService.create({ ...inquiry, status: "Active" });

    expect(result).toMatchObject({ outcome: "invalid" });
    expect(result.outcome === "invalid" && Object.keys(result.fields)).toEqual([
      "dateOfBirth",
      "address.line1",
      "address.city",
      "address.state",
    ]);
    expect((await db.query("SELECT 1 FROM patients")).rowCount).toBe(0);
  });

  it("creates an inquiry with only a name and ZIP code", async () => {
    const result = await patientService.create(inquiry);

    expect(result).toMatchObject({ outcome: "created", patient: { status: "Inquiry" } });
  });

  it("refuses a full update that makes an incomplete patient Active", async () => {
    const patient = await stored({ ...inquiry, status: "Onboarding" });

    const result = await patientService.update(patient.id, { ...patient, status: "Active" });

    expect(result).toMatchObject({ outcome: "invalid" });
    expect((await repository.findById(patient.id))?.status).toBe("Onboarding");
  });

  it("refuses to move an incomplete patient to Active with a status change", async () => {
    const patient = await stored({ ...inquiry, status: "Onboarding" });

    const result = await patientService.changeStatus(patient.id, { status: "Active" });

    expect(result.outcome === "invalid" && Object.keys(result.fields)).toEqual([
      "dateOfBirth",
      "address.line1",
      "address.city",
      "address.state",
    ]);
    expect((await repository.findById(patient.id))?.status).toBe("Onboarding");
  });

  it("moves a complete patient to Active with a status change, keeping every other field", async () => {
    const patient = await stored(complete);

    const result = await patientService.changeStatus(patient.id, { status: "Active" });

    expect(result).toMatchObject({
      outcome: "updated",
      patient: { ...complete, id: patient.id, status: "Active" },
    });
  });

  it("lets an incomplete patient move to any status other than Active", async () => {
    const patient = await stored(inquiry);

    for (const status of ["Onboarding", "Churned", "Onboarding", "Inquiry"] as const) {
      expect(await patientService.changeStatus(patient.id, { status })).toMatchObject({
        outcome: "updated",
        patient: { status },
      });
    }
  });
});

describe("the table of allowed status changes", () => {
  const PAIRS = [
    { from: "Inquiry", to: "Onboarding", allowed: true },
    { from: "Inquiry", to: "Active", allowed: false },
    { from: "Inquiry", to: "Churned", allowed: false },
    { from: "Onboarding", to: "Inquiry", allowed: true },
    { from: "Onboarding", to: "Active", allowed: true },
    { from: "Onboarding", to: "Churned", allowed: true },
    { from: "Active", to: "Inquiry", allowed: false },
    { from: "Active", to: "Onboarding", allowed: true },
    { from: "Active", to: "Churned", allowed: true },
    { from: "Churned", to: "Inquiry", allowed: false },
    { from: "Churned", to: "Onboarding", allowed: true },
    { from: "Churned", to: "Active", allowed: true },
  ] as const;

  /** The two ways to change a status: on its own, and with the whole record. */
  const WAYS = {
    changeStatus: (patient: Patient, status: PatientStatus) =>
      patientService.changeStatus(patient.id, { status }),
    update: (patient: Patient, status: PatientStatus) =>
      patientService.update(patient.id, { ...patient, status }),
  };

  it.each(PAIRS)("$from to $to: allowed is $allowed", async ({ from, to, allowed }) => {
    for (const change of Object.values(WAYS)) {
      const patient = await stored({ ...complete, status: from });
      const result = await change(patient, to);

      if (allowed) {
        expect(result).toMatchObject({ outcome: "updated", patient: { status: to } });
      } else {
        expect(result).toMatchObject({
          outcome: "invalid",
          fields: { status: expect.stringContaining("can only move to") },
        });
      }
      expect((await repository.findById(patient.id))?.status).toBe(allowed ? to : from);

      // An allowed move into Active still needs the complete record.
      if (allowed && to === "Active") {
        const incomplete = await stored({ ...complete, dateOfBirth: null, status: from });
        expect(await change(incomplete, to)).toMatchObject({
          outcome: "invalid",
          fields: { dateOfBirth: "Date of birth is required for Active status." },
        });
        expect((await repository.findById(incomplete.id))?.status).toBe(from);
      }
    }
  });

  it("does not apply when the status stays the same and other fields are edited", async () => {
    for (const status of PATIENT_STATUSES) {
      const patient = await stored({ ...complete, status });

      const result = await patientService.update(patient.id, {
        ...patient,
        lastName: "Reyes",
      });

      expect(result).toMatchObject({ outcome: "updated", patient: { lastName: "Reyes", status } });
    }
  });

  it("does not limit the status a new patient starts in", async () => {
    for (const status of PATIENT_STATUSES) {
      expect(await patientService.create({ ...complete, status })).toMatchObject({
        outcome: "created",
        patient: { status },
      });
    }
  });
});

describe("the version of a patient", () => {
  it("goes up with every change, including one to the address alone, and not with a refusal", async () => {
    const created = await stored(complete);
    expect(created.version).toBe(1);

    await patientService.changeStatus(created.id, { status: "Active" });
    const active = (await repository.findById(created.id))!;
    expect(active.version).toBe(2);

    const address = { ...active.address, line1: "500 Pine St" };
    await patientService.update(created.id, { ...active, address });
    expect((await repository.findById(created.id))?.version).toBe(3);

    await patientService.changeStatus(created.id, { status: "Inquiry" });
    await patientService.update(created.id, active);
    expect((await repository.findById(created.id))?.version).toBe(3);
  });

  it("decides what is outdated, whatever the clock says", async () => {
    const opened = await stored(complete);
    await patientService.changeStatus(opened.id, { status: "Active" });
    await db.query("UPDATE patients SET updated_at = $2 WHERE id = $1", [
      opened.id,
      opened.updatedAt,
    ]);

    expect(await patientService.update(opened.id, opened)).toMatchObject({ outcome: "outdated" });
  });
});

describe("a change while someone else is editing the patient", () => {
  /**
   * Makes `edit` in a transaction that commits only once `change` is waiting
   * for it, so the edit always lands in the middle of the change.
   */
  async function during<T>(id: string, edit: string, change: () => Promise<T>): Promise<T> {
    const editor = await db.connect();
    try {
      const { rows } = await editor.query<{ pid: number }>("SELECT pg_backend_pid() AS pid");
      await editor.query("BEGIN");
      // Like the repository's own update, an edit takes the patient's row first.
      await editor.query("UPDATE patients SET version = version + 1 WHERE id = $1", [id]);
      await editor.query(edit, [id]);

      const changing = change();
      await vi.waitFor(async () => {
        const waiting = await db.query(
          "SELECT 1 FROM pg_stat_activity WHERE $1::int = ANY(pg_blocking_pids(pid))",
          [rows[0]!.pid],
        );
        expect(waiting.rowCount).toBe(1);
      });
      await editor.query("COMMIT");
      return await changing;
    } finally {
      editor.release();
    }
  }

  const RENAME = "UPDATE patients SET first_name = 'Renamed' WHERE id = $1";

  it("refuses a full update, so the other edit is kept", async () => {
    const patient = await stored(complete);

    const result = await during(patient.id, RENAME, () =>
      patientService.update(patient.id, { ...patient, lastName: "Reyes" }),
    );

    expect(result).toMatchObject({ outcome: "outdated" });
    expect(await repository.findById(patient.id)).toMatchObject({
      firstName: "Renamed",
      lastName: "Okafor",
    });
  });

  it("changes the status and keeps a rename made in between", async () => {
    const patient = await stored(complete);

    const result = await during(patient.id, RENAME, () =>
      patientService.changeStatus(patient.id, { status: "Active" }),
    );

    const expected = { firstName: "Renamed", status: "Active" };
    expect(result).toMatchObject({ outcome: "updated", patient: expected });
    expect(await repository.findById(patient.id)).toMatchObject(expected);
  });

  it("checks the table against the status as it is now, not as it was", async () => {
    const patient = await stored(complete);
    const setActive = "UPDATE patients SET status = 'Active' WHERE id = $1";

    const result = await during(patient.id, setActive, () =>
      patientService.changeStatus(patient.id, { status: "Inquiry" }),
    );

    expect(result).toMatchObject({
      outcome: "invalid",
      fields: { status: "An Active patient can only move to Churned or Onboarding." },
    });
    expect((await repository.findById(patient.id))?.status).toBe("Active");
  });

  it.each([
    ["dateOfBirth", "UPDATE patients SET date_of_birth = NULL WHERE id = $1"],
    ["address.city", "UPDATE addresses SET city = NULL WHERE patient_id = $1"],
  ])("refuses Active when %s is cleared in between", async (field, edit) => {
    const patient = await stored(complete);

    const result = await during(patient.id, edit, () =>
      patientService.changeStatus(patient.id, { status: "Active" }),
    );

    expect(result.outcome === "invalid" && Object.keys(result.fields)).toEqual([field]);
    expect((await repository.findById(patient.id))?.status).toBe("Onboarding");
  });

  it("keeps an Inquiry that starts onboarding while it is being deleted", async () => {
    const patient = await stored(inquiry);

    const result = await during(
      patient.id,
      "UPDATE patients SET status = 'Onboarding' WHERE id = $1",
      () => patientService.remove(patient.id),
    );

    expect(result).toMatchObject({ outcome: "not-deletable" });
    expect((await repository.findById(patient.id))?.status).toBe("Onboarding");
  });
});

describe("the delete rule", () => {
  it("deletes an Inquiry", async () => {
    const patient = await stored(inquiry);

    expect(await patientService.remove(patient.id)).toEqual({ outcome: "deleted" });
    expect(await repository.findById(patient.id)).toBeNull();
  });

  it.each(["Onboarding", "Active", "Churned"] as const)(
    "keeps a patient who is %s and gives the shared reason",
    async (status) => {
      const patient = await stored({ ...complete, status });

      const result = await patientService.remove(patient.id);

      const decision = decideDelete(patient);
      expect(decision.allowed).toBe(false);
      expect(result).toEqual({
        outcome: "not-deletable",
        reason: !decision.allowed && decision.reason,
      });
      expect(await repository.findById(patient.id)).not.toBeNull();
    },
  );

  it("keeps a patient who was Active and has been moved back to Inquiry", async () => {
    const patient = await stored({ ...complete, status: "Active" });
    await patientService.changeStatus(patient.id, { status: "Onboarding" });
    await patientService.changeStatus(patient.id, { status: "Inquiry" });

    const result = await patientService.remove(patient.id);

    expect(result).toMatchObject({ outcome: "not-deletable" });
    expect(result.outcome === "not-deletable" && result.reason).toMatch(/has been Active/);
    expect(await repository.findById(patient.id)).not.toBeNull();
  });

  it("deletes an Inquiry who went to Onboarding and back without being Active", async () => {
    const patient = await stored(inquiry);
    await patientService.changeStatus(patient.id, { status: "Onboarding" });
    await patientService.changeStatus(patient.id, { status: "Inquiry" });

    expect(await patientService.remove(patient.id)).toEqual({ outcome: "deleted" });
  });

  it("reports not found when the inquiry was already deleted", async () => {
    const patient = await stored(inquiry);
    await patientService.remove(patient.id);

    expect(await patientService.remove(patient.id)).toEqual({ outcome: "not-found" });
  });

  it("reports an unknown or malformed id as not found", async () => {
    expect(await patientService.remove(UNKNOWN_ID)).toEqual({ outcome: "not-found" });
    expect(await patientService.remove("not-a-uuid")).toEqual({ outcome: "not-found" });
  });
});

describe("remembering that a patient has been Active", () => {
  it.each([
    ["Inquiry", false],
    ["Onboarding", false],
    ["Active", true],
    ["Churned", true],
  ] as const)("a patient added as %s has hasBeenActive %s", async (status, expected) => {
    const result = await patientService.create({ ...complete, status });

    expect(result.outcome === "created" && result.patient.hasBeenActive).toBe(expected);
  });

  it("is set by a status change to Active and kept when the change is undone", async () => {
    const patient = await stored(complete);
    expect(patient.hasBeenActive).toBe(false);

    const active = await patientService.changeStatus(patient.id, { status: "Active" });
    expect(active.outcome === "updated" && active.patient.hasBeenActive).toBe(true);

    const undone = await patientService.changeStatus(patient.id, { status: "Onboarding" });
    expect(undone.outcome === "updated" && undone.patient.hasBeenActive).toBe(true);
  });

  it("is set by an edit that makes the patient Active, and kept by later edits", async () => {
    const patient = await stored(complete);

    const active = await patientService.update(patient.id, {
      ...complete,
      status: "Active",
      version: patient.version,
    });
    expect(active.outcome === "updated" && active.patient.hasBeenActive).toBe(true);

    const renamed = await patientService.update(patient.id, {
      ...complete,
      firstName: "Mia",
      version: patient.version + 1,
    });
    expect(renamed.outcome === "updated" && renamed.patient).toMatchObject({
      status: "Onboarding",
      hasBeenActive: true,
    });
  });

  it("is not set for a patient who leaves during onboarding", async () => {
    const patient = await stored(complete);

    const churned = await patientService.changeStatus(patient.id, { status: "Churned" });

    expect(churned.outcome === "updated" && churned.patient.hasBeenActive).toBe(false);
  });

  it("cannot be set or cleared by what a client sends", async () => {
    const result = await patientService.create({ ...inquiry, hasBeenActive: true });

    expect(result.outcome === "created" && result.patient.hasBeenActive).toBe(false);
  });
});
