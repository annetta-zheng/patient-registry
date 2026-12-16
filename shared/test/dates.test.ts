import { describe, expect, it } from "vitest";
import {
  calculateAge,
  formatIsoDate,
  parseIsoDate,
  parseTypedDate,
  toIsoDate,
} from "../src/index.js";

describe("parseIsoDate", () => {
  it("reads a calendar date", () => {
    expect(parseIsoDate("1988-04-17")).toEqual({ year: 1988, month: 4, day: 17 });
  });

  it("accepts 29 February only in a leap year", () => {
    expect(parseIsoDate("2024-02-29")).not.toBeNull();
    expect(parseIsoDate("2023-02-29")).toBeNull();
  });

  it.each(["2023-02-30", "2023-13-01", "04/17/1988", "1988-4-17", "1988-04-17T00:00:00Z", ""])(
    "rejects %j",
    (value) => {
      expect(parseIsoDate(value)).toBeNull();
    },
  );
});

describe("parseTypedDate", () => {
  it.each([
    "4/17/1988",
    "04/17/1988",
    "04-17-1988",
    "4.17.1988",
    "04171988",
    "1988-04-17",
    " 4/17/1988 ",
  ])("reads %j as 17 April 1988", (typed) => {
    expect(parseTypedDate(typed)).toBe("1988-04-17");
  });

  it.each(["4/17/88", "17/4/1988", "2/30/1988", "4/17", "April 17", ""])("rejects %j", (typed) => {
    expect(parseTypedDate(typed)).toBeNull();
  });
});

describe("toIsoDate", () => {
  it("uses the local calendar day, even late in the evening", () => {
    // Converting through UTC (toISOString) would give the next day west of Greenwich.
    expect(toIsoDate(new Date(2026, 11, 15, 23, 30))).toBe("2026-12-15");
  });
});

describe("calculateAge", () => {
  it("counts a year only once the birthday has passed", () => {
    expect(calculateAge("1988-04-17", "2026-04-16")).toBe(37);
    expect(calculateAge("1988-04-17", "2026-04-17")).toBe(38);
  });

  it("is zero for a baby and null for an invalid date", () => {
    expect(calculateAge("2026-12-01", "2026-12-15")).toBe(0);
    expect(calculateAge("not a date", "2026-12-15")).toBeNull();
  });
});

describe("formatIsoDate", () => {
  it("formats without shifting the day", () => {
    expect(formatIsoDate("2000-01-01")).toBe("Jan 1, 2000");
  });
});
