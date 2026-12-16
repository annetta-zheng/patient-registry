import zipcodes from "zipcodes";
import {
  fiveDigitZip,
  US_STATE_CODES,
  type UsStateCode,
  type ZipCodeMatch,
} from "@patient-records/shared";

const supportedStates = new Set<string>(US_STATE_CODES);

/**
 * Finds the city and state for a ZIP code or ZIP+4 so the form can fill them in.
 *
 * The lookup uses a dataset bundled with the server. Nothing a provider types
 * about a patient is sent to a third-party address service.
 */
export function lookUpZipCode(postalCode: string): ZipCodeMatch | null {
  const zip = fiveDigitZip(postalCode);
  if (!zip) return null;

  const match = zipcodes.lookup(zip);
  // The dataset also covers territories and military codes that the app does not accept.
  if (!match || !supportedStates.has(match.state)) return null;

  return { postalCode: zip, city: match.city, state: match.state as UsStateCode };
}
