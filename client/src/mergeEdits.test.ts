import { describe, expect, it } from "vitest";
import type { Patient, PatientInput } from "@patient-records/shared";
import { explainStatusClash, mergeEdits, takeFields } from "./mergeEdits";
import { buildPatient } from "./test/utils";

const base = buildPatient({ status: "Onboarding" });

/** What the form sends: the editable fields only. */
const mine = (changes: Partial<PatientInput> = {}): PatientInput => ({
  ...takeFields(base, base, []),
  ...changes,
});
const theirs = (changes: Partial<Patient>): Patient => ({ ...base, ...changes });

describe("mergeEdits", () => {
  it("keeps both people's changes when they touched different fields", () => {
    const address = { ...base.address, line1: "500 Pine St" };

    expect(mergeEdits(base, mine({ address }), theirs({ status: "Active" }))).toEqual({
      merged: mine({ address, status: "Active" }),
      conflicts: [],
    });
  });

  it("reports a conflict when both changed a field to different values", () => {
    const result = mergeEdits(base, mine({ lastName: "Mine" }), theirs({ lastName: "Theirs" }));

    expect(result.conflicts).toEqual(["lastName"]);
  });

  it("has no conflict when both made the same change", () => {
    const result = mergeEdits(base, mine({ middleName: null }), theirs({ middleName: null }));

    expect(result).toEqual({ merged: mine({ middleName: null }), conflicts: [] });
  });

  it("never mixes two people's addresses", () => {
    const myAddress = { ...base.address, line1: "500 Pine St" };
    const theirAddress = { ...base.address, city: "Salem" };

    const result = mergeEdits(
      base,
      mine({ address: myAddress }),
      theirs({ address: theirAddress }),
    );

    expect(result.conflicts).toEqual(["address"]);
    expect(result.merged.address).toEqual(myAddress);
  });

  it.each([
    ["I clear what their Active needs", { dateOfBirth: null }, { status: "Active" }],
    ["they clear what my Active needs", { status: "Active" }, { dateOfBirth: null }],
  ] as const)("reports a conflict when %s", (_case, myChange, theirChange) => {
    const result = mergeEdits(base, mine(myChange), theirs(theirChange));

    expect(result.conflicts).toEqual(["dateOfBirth", "status"]);
    expect(result.merged).toEqual(mine(myChange));
  });

  it("always leaves a way out when their status cannot follow or precede mine", () => {
    const latest = theirs({ status: "Active" });

    const { merged, conflicts } = mergeEdits(
      base,
      mine({ status: "Inquiry", dateOfBirth: null }),
      latest,
    );

    // My Inquiry cannot follow their Active, and their Active needs the date of birth I cleared.
    expect(conflicts).toEqual(["dateOfBirth", "status"]);
    expect(explainStatusClash(merged, latest)).toBe(
      "An Active patient can only move to Churned or Onboarding.",
    );
    expect(explainStatusClash(takeFields(merged, latest, ["status"]), latest)).toBe(
      "Active needs a date of birth.",
    );
    expect(explainStatusClash(takeFields(merged, latest, conflicts), latest)).toBeNull();
  });
});
