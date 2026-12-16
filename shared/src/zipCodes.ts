import type { UsStateCode } from "./usStates.js";

const ZIP_CODE = /^(\d{5})(-\d{4})?$/;

/**
 * The five-digit part of a ZIP code ("12345") or ZIP+4 ("12345-6789"), or null
 * for text in neither format. This is the only place that knows the format. It
 * does not say whether the ZIP code exists.
 */
export function fiveDigitZip(postalCode: string): string | null {
  return ZIP_CODE.exec(postalCode)?.[1] ?? null;
}

/** What `GET /api/zip-codes/:zip` returns: the city and state a ZIP code belongs to. */
export interface ZipCodeMatch {
  postalCode: string;
  city: string;
  state: UsStateCode;
}
