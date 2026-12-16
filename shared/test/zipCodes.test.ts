import { expect, it } from "vitest";
import { fiveDigitZip } from "../src/index.js";

it("takes the five-digit part of a ZIP code or ZIP+4", () => {
  expect(fiveDigitZip("97205")).toBe("97205");
  expect(fiveDigitZip("97205-1234")).toBe("97205");
});

it.each(["", "9720", "972051", "97205-", "97205-12", "97205 1234", "abcde"])(
  "reads nothing from %j",
  (text) => {
    expect(fiveDigitZip(text)).toBeNull();
  },
);
