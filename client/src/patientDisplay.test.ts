import { describe, expect, it } from "vitest";
import { COMPLETABLE_FIELDS, type Address } from "@patient-records/shared";
import {
  formatAddedAgo,
  formatAddressLines,
  formatAge,
  formatLocation,
  joinFieldLabels,
  summarizeMissingFields,
} from "./patientDisplay";

const address = (parts: Partial<Address>): Address => ({
  line1: null,
  line2: null,
  city: null,
  state: null,
  postalCode: null,
  ...parts,
});

const fields = (...paths: string[]) =>
  COMPLETABLE_FIELDS.filter((field) => paths.includes(field.path));

describe("patient display", () => {
  it("writes an age a parent would say", () => {
    const yearsAgo = (years: number, days = 0) => {
      const date = new Date();
      date.setFullYear(date.getFullYear() - years);
      date.setDate(date.getDate() - days);
      // The local calendar date, as a provider would type it.
      const pad = (n: number) => String(n).padStart(2, "0");
      return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
    };

    expect(formatAge(yearsAgo(0, 30))).toBe("under 1 year old");
    expect(formatAge(yearsAgo(1, 1))).toBe("1 year old");
    expect(formatAge(yearsAgo(7, 1))).toBe("7 years old");
    expect(formatAge(null)).toBeNull();
  });

  it("names a ZIP code shown on its own, and leaves out what is missing", () => {
    expect(formatLocation(address({ city: "Long Beach", state: "CA" }))).toBe("Long Beach, CA");
    expect(formatLocation(address({ state: "CA" }))).toBe("CA");
    expect(formatLocation(address({ postalCode: "90802" }))).toBe("ZIP 90802");
    expect(formatLocation(address({}))).toBeNull();

    expect(formatAddressLines(address({ postalCode: "90802" }))).toEqual(["ZIP 90802"]);
    expect(
      formatAddressLines(
        address({ line1: "412 Alder St", city: "Long Beach", postalCode: "90802" }),
      ),
    ).toEqual(["412 Alder St", "Long Beach 90802"]);
    expect(formatAddressLines(address({}))).toEqual([]);
  });

  it("counts calendar days, so late last night reads as Yesterday", () => {
    const now = new Date(2026, 11, 15, 0, 30);

    expect(formatAddedAgo(new Date(2026, 11, 15, 0, 5).toISOString(), now)).toBe("Today");
    expect(formatAddedAgo(new Date(2026, 11, 14, 23, 50).toISOString(), now)).toBe("Yesterday");
    expect(formatAddedAgo(new Date(2026, 11, 10, 12, 0).toISOString(), now)).toBe("5 days ago");
  });

  it("joins missing fields the way a sentence would", () => {
    expect(joinFieldLabels(fields("dateOfBirth"))).toBe("date of birth");
    expect(joinFieldLabels(fields("dateOfBirth", "address.line1"))).toBe(
      "date of birth and street address",
    );
    expect(joinFieldLabels(fields("dateOfBirth", "address.city", "address.state"))).toBe(
      "date of birth, city and state",
    );
    expect(joinFieldLabels(fields("address.postalCode"))).toBe("ZIP code");
  });

  it("shortens several missing address parts to 'address' for the list", () => {
    expect(summarizeMissingFields(fields("address.line1"))).toBe("street address");
    expect(summarizeMissingFields(fields("dateOfBirth", "address.line1", "address.city"))).toBe(
      "date of birth, address",
    );
    expect(summarizeMissingFields([])).toBe("");
  });
});
