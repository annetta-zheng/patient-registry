import { describe, expect, it } from "vitest";
import {
  decideDelete,
  decideStatusChange,
  DELETABLE_STATUSES,
  getMissingFields,
  missingFieldErrors,
  PATIENT_STATUSES,
  setsHasBeenActive,
  type PatientStatus,
} from "../src/index.js";

const complete = {
  dateOfBirth: "2016-04-17",
  address: { line1: "412 Alder St", city: "Portland", state: "OR", postalCode: "97205" },
};

const paths = (record: Parameters<typeof getMissingFields>[0], status: PatientStatus) =>
  getMissingFields(record, status).map((field) => field.path);

describe("getMissingFields", () => {
  it("asks nothing of Inquiry, Onboarding or Churned", () => {
    for (const status of ["Inquiry", "Onboarding", "Churned"] as const) {
      expect(paths({}, status)).toEqual([]);
    }
  });

  it("lists everything an empty record needs to become Active, in form order", () => {
    expect(paths({}, "Active")).toEqual([
      "dateOfBirth",
      "address.line1",
      "address.postalCode",
      "address.city",
      "address.state",
    ]);
  });

  it("treats blank form strings and API nulls alike", () => {
    expect(
      paths(
        {
          dateOfBirth: "  ",
          address: { line1: null, city: "Portland", state: "", postalCode: "97205" },
        },
        "Active",
      ),
    ).toEqual(["dateOfBirth", "address.line1", "address.state"]);
  });

  it("finds nothing missing on a complete record", () => {
    expect(paths(complete, "Active")).toEqual([]);
  });
});

describe("missingFieldErrors", () => {
  it("names the field and the status, keyed by the field's path", () => {
    expect(missingFieldErrors({ ...complete, dateOfBirth: null }, "Active")).toEqual({
      dateOfBirth: "Date of birth is required for Active status.",
    });
  });

  it("is empty when nothing is missing", () => {
    expect(missingFieldErrors(complete, "Active")).toEqual({});
  });
});

describe("decideDelete", () => {
  it("allows deleting only an Inquiry who has never been Active", () => {
    const deletable = PATIENT_STATUSES.flatMap((status) =>
      [false, true]
        .filter((hasBeenActive) => decideDelete({ status, hasBeenActive }).allowed)
        .map((hasBeenActive) => ({ status, hasBeenActive })),
    );

    expect(deletable).toEqual([{ status: "Inquiry", hasBeenActive: false }]);
    expect(DELETABLE_STATUSES).toEqual(["Inquiry"]);
  });

  it("explains, for each status that is kept, why it cannot be deleted", () => {
    const reasons = Object.fromEntries(
      (["Onboarding", "Active", "Churned"] as const).map((status) => {
        const decision = decideDelete({ status, hasBeenActive: false });
        return [status, decision.allowed ? null : decision.reason];
      }),
    );

    expect(reasons).toEqual({
      Onboarding:
        "Only an Inquiry can be deleted. This family has started onboarding, so the record is kept: to close it, change the status to Churned.",
      Active:
        "Only an Inquiry can be deleted. This patient is receiving care, so the record is kept: to close it, change the status to Churned.",
      Churned:
        "Only an Inquiry can be deleted. This record is already closed as Churned and is kept.",
    });
  });

  it("keeps an Inquiry who was once Active, and says how to close the record", () => {
    expect(decideDelete({ status: "Inquiry", hasBeenActive: true })).toEqual({
      allowed: false,
      reason:
        "This patient has been Active, so the record is kept even as an Inquiry: to close it, change the status to Onboarding and then to Churned.",
    });
  });
});

describe("setsHasBeenActive", () => {
  it("marks a patient who becomes Active, whether new or already stored", () => {
    expect(setsHasBeenActive("Active", true)).toBe(true);
    expect(setsHasBeenActive("Active", false)).toBe(true);
  });

  it("marks a record first entered as Churned, but not a patient who churns from Onboarding", () => {
    expect(setsHasBeenActive("Churned", true)).toBe(true);
    expect(setsHasBeenActive("Churned", false)).toBe(false);
  });

  it.each(["Inquiry", "Onboarding"] as const)("does not mark %s", (status) => {
    expect(setsHasBeenActive(status, true)).toBe(false);
    expect(setsHasBeenActive(status, false)).toBe(false);
  });
});

describe("decideStatusChange", () => {
  it("names what is allowed when it refuses", () => {
    const reason = (from: PatientStatus, to: PatientStatus) => {
      const decision = decideStatusChange(from, to);
      return decision.allowed ? null : decision.reason;
    };

    const fromInquiry =
      "An Inquiry can only move to Onboarding. To remove one that went nowhere, delete it.";
    expect(reason("Inquiry", "Active")).toBe(fromInquiry);
    expect(reason("Inquiry", "Churned")).toBe(fromInquiry);
    expect(reason("Active", "Inquiry")).toBe(
      "An Active patient can only move to Churned or Onboarding.",
    );
    expect(reason("Churned", "Inquiry")).toBe(
      "A Churned patient can only move to Onboarding or Active.",
    );
  });

  it("always allows keeping the same status", () => {
    for (const status of PATIENT_STATUSES) {
      expect(decideStatusChange(status, status)).toEqual({ allowed: true });
    }
  });
});
