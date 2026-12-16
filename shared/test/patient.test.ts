import { describe, expect, it } from "vitest";
import {
  duplicateCheckSchema,
  identityToCheck,
  patientInputSchema,
  patientListQuerySchema,
  readPatientListQuery,
  toFieldErrors,
  toIsoDate,
} from "../src/index.js";

const valid = {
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
};

const errorsFor = (input: unknown) => {
  const result = patientInputSchema.safeParse(input);
  return result.success ? {} : toFieldErrors(result.error);
};

describe("patientInputSchema", () => {
  it("accepts a complete patient", () => {
    expect(patientInputSchema.parse(valid)).toEqual(valid);
  });

  it("trims text and turns blank optional fields into null", () => {
    const parsed = patientInputSchema.parse({
      ...valid,
      firstName: "  Maya ",
      middleName: "  ",
      address: { ...valid.address, line2: undefined },
    });

    expect(parsed.firstName).toBe("Maya");
    expect(parsed.middleName).toBeNull();
    expect(parsed.address.line2).toBeNull();
  });

  it("accepts a date of birth of today and rejects tomorrow", () => {
    const today = new Date();
    const tomorrow = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1);

    expect(errorsFor({ ...valid, dateOfBirth: toIsoDate(today) })).toEqual({});
    expect(errorsFor({ ...valid, dateOfBirth: toIsoDate(tomorrow) })).toEqual({
      dateOfBirth: "Date of birth cannot be in the future.",
    });
  });

  it("accepts ZIP and ZIP+4", () => {
    const withZip = (postalCode: string) => ({
      ...valid,
      address: { ...valid.address, postalCode },
    });

    expect(errorsFor(withZip("97205"))).toEqual({});
    expect(errorsFor(withZip("97205-1234"))).toEqual({});
    expect(errorsFor(withZip("97205-12"))).toHaveProperty(["address.postalCode"]);
  });

  it("needs only a first and last name, so an empty form reports just those two", () => {
    const emptyForm = {
      firstName: "",
      middleName: "",
      lastName: "",
      dateOfBirth: "",
      status: "Inquiry",
      address: { line1: "", line2: "", city: "", state: "", postalCode: "" },
    };

    expect(errorsFor(emptyForm)).toEqual({
      firstName: "First name is required.",
      lastName: "Last name is required.",
    });
  });

  it("saves a ZIP code alone and stores the rest of the address as null", () => {
    const parsed = patientInputSchema.parse({
      firstName: "Jordan",
      lastName: "Reyes",
      address: { postalCode: "00000" },
    });

    expect(parsed).toEqual({
      firstName: "Jordan",
      middleName: null,
      lastName: "Reyes",
      dateOfBirth: null,
      status: "Inquiry",
      address: { line1: null, line2: null, city: null, state: null, postalCode: "00000" },
    });
  });

  it("refuses an incomplete Active patient and names each missing field", () => {
    expect(
      errorsFor({
        ...valid,
        dateOfBirth: null,
        address: { ...valid.address, line1: "", state: null },
      }),
    ).toEqual({
      dateOfBirth: "Date of birth is required for Active status.",
      "address.line1": "Street address is required for Active status.",
      "address.state": "State is required for Active status.",
    });
  });

  it("checks format only, so a placeholder ZIP code passes", () => {
    expect(errorsFor({ ...valid, address: { ...valid.address, postalCode: "00000" } })).toEqual({});
    expect(errorsFor({ ...valid, address: { ...valid.address, state: "ZZ" } })).toEqual({
      "address.state": "Select a state from the list.",
    });
  });

  it("tidies spaces and case the way the form does, and keeps mixed case as sent", () => {
    const parsed = patientInputSchema.parse({
      ...valid,
      firstName: "  maya ",
      middleName: "ELISE",
      lastName: "Okafor\t\n",
      address: { ...valid.address, line1: "  412  Alder   St ", city: "Portland", state: "or" },
    });

    expect(parsed).toMatchObject({
      firstName: "Maya",
      middleName: "Elise",
      lastName: "Okafor",
      address: { line1: "412 Alder St", state: "OR" },
    });
    expect(
      patientInputSchema.parse({ ...valid, firstName: "D'Angelo", middleName: "de la Cruz" }),
    ).toMatchObject({ firstName: "D'Angelo", middleName: "de la Cruz" });
  });

  it("refuses hidden characters such as NUL, with a message on the field", () => {
    expect(errorsFor({ ...valid, firstName: "Em\u0000ma" })).toEqual({
      firstName: "First name contains a hidden character. Retype it without pasting.",
    });
    expect(
      errorsFor({ ...valid, address: { ...valid.address, line1: "412\u0007 Alder St" } }),
    ).toEqual({
      "address.line1": "Street address contains a hidden character. Retype it without pasting.",
    });
  });

  it("limits the length of names", () => {
    expect(errorsFor({ ...valid, lastName: "x".repeat(101) })).toEqual({
      lastName: "Last name must be 100 characters or fewer.",
    });
  });
});

describe("duplicateCheckSchema", () => {
  it("tidies the name as a save would, and keeps only what a match uses", () => {
    expect(
      duplicateCheckSchema.parse({
        firstName: "  maya ",
        lastName: "OKAFOR",
        dateOfBirth: "2016-04-17",
        status: "Active",
      }),
    ).toEqual({ firstName: "Maya", lastName: "Okafor", dateOfBirth: "2016-04-17" });
    expect(duplicateCheckSchema.parse({ firstName: "Maya", lastName: "Okafor" })).toEqual({
      firstName: "Maya",
      lastName: "Okafor",
      dateOfBirth: null,
    });
  });

  it("refuses an id that is not a patient id", () => {
    const result = duplicateCheckSchema.safeParse({
      firstName: "Maya",
      lastName: "Okafor",
      excludeId: "7",
    });

    expect(result.success ? {} : toFieldErrors(result.error)).toEqual({
      excludeId: "Enter a patient id.",
    });
  });
});

describe("identityToCheck", () => {
  const identity = { firstName: "Maya", lastName: "Okafor", dateOfBirth: "2016-04-17" };

  it("is the name and date of birth, and nothing without a date of birth", () => {
    expect(identityToCheck({ ...valid, ...identity })).toEqual(identity);
    expect(identityToCheck({ ...identity, dateOfBirth: null })).toBeNull();
  });

  it("is nothing for an edit that keeps them, and the new values when one changes", () => {
    expect(identityToCheck({ ...identity }, identity)).toBeNull();
    for (const change of [
      { firstName: "Mia" },
      { lastName: "Reyes" },
      { dateOfBirth: "2016-04-18" },
    ]) {
      const edited = { ...identity, ...change };
      expect(identityToCheck(edited, identity)).toEqual(edited);
    }
  });
});

describe("patientListQuerySchema", () => {
  it("fills in defaults and converts numbers from the query string", () => {
    expect(patientListQuerySchema.parse({ page: "3" })).toEqual({
      search: "",
      sort: "lastName",
      order: "asc",
      page: 3,
      pageSize: 25,
    });
  });
});

describe("readPatientListQuery", () => {
  it("uses the API's defaults for anything missing", () => {
    expect(readPatientListQuery({})).toEqual(patientListQuerySchema.parse({}));
  });

  it("keeps valid values", () => {
    expect(
      readPatientListQuery({
        search: " maya ",
        status: "Active",
        sort: "dateOfBirth",
        order: "desc",
        page: "2",
      }),
    ).toEqual({
      search: "maya",
      status: "Active",
      sort: "dateOfBirth",
      order: "desc",
      page: 2,
      pageSize: 25,
    });
  });

  it("replaces each value the API would reject with that option's default", () => {
    expect(
      readPatientListQuery({
        status: "Archived",
        sort: "favouriteColour",
        order: "sideways",
        page: "0",
        pageSize: "5000",
      }),
    ).toEqual({ search: "", sort: "lastName", order: "asc", page: 1, pageSize: 25 });
    expect(readPatientListQuery({ page: "two", status: null })).toMatchObject({ page: 1 });
  });
});
