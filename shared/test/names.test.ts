import { describe, expect, it } from "vitest";
import { capitalizeName, formatFullName, formatListName } from "../src/index.js";

describe("capitalizeName", () => {
  it.each([
    ["maya", "Maya"],
    ["MAYA", "Maya"],
    ["mary jane", "Mary Jane"],
    ["o'brien-smith", "O'Brien-Smith"],
    ["  maya   elise ", "Maya Elise"],
    ["élodie", "Élodie"],
  ])("capitalises %j to %j", (typed, expected) => {
    expect(capitalizeName(typed)).toBe(expected);
  });

  it.each(["McDonald", "de la Cruz", "DeShawn", "J", "JD", ""])("leaves %j as typed", (typed) => {
    expect(capitalizeName(typed)).toBe(typed);
  });
});

describe("name formatting", () => {
  const withMiddle = { firstName: "Maya", middleName: "Elise", lastName: "Okafor" };
  const withoutMiddle = { firstName: "Daniel", middleName: null, lastName: "Nguyen" };

  it("writes the full name in reading order", () => {
    expect(formatFullName(withMiddle)).toBe("Maya Elise Okafor");
    expect(formatFullName(withoutMiddle)).toBe("Daniel Nguyen");
  });

  it("writes the list name last name first, with a middle initial", () => {
    expect(formatListName(withMiddle)).toBe("Okafor, Maya E.");
    expect(formatListName(withoutMiddle)).toBe("Nguyen, Daniel");
  });
});
