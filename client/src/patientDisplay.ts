/**
 * How patient values read on screen. A record can be partly filled in, so
 * every helper here has an answer for a missing value: nothing reads
 * "Invalid date", "null" or "NaN years old".
 */
import {
  calculateAge,
  formatIsoDate,
  type Address,
  type CompletableField,
} from "@patient-records/shared";

/** "38 years old", "under 1 year old", or null when there is no date of birth. */
export function formatAge(dateOfBirth: string | null): string | null {
  const age = dateOfBirth ? calculateAge(dateOfBirth) : null;
  if (age === null) return null;
  if (age < 1) return "under 1 year old";
  return age === 1 ? "1 year old" : `${age} years old`;
}

/** "Apr 17, 1988", or null when there is no date of birth. */
export function formatDateOfBirth(dateOfBirth: string | null): string | null {
  return dateOfBirth ? formatIsoDate(dateOfBirth) : null;
}

/** "Portland, OR" for the list, falling back to whatever part is known. */
export function formatLocation(address: Address): string | null {
  const place = [address.city, address.state].filter(Boolean).join(", ");
  if (place) return place;
  return address.postalCode ? `ZIP ${address.postalCode}` : null;
}

/** The lines of a full or partial address, ready to print one under another. */
export function formatAddressLines(address: Address): string[] {
  const place = [address.city, address.state].filter(Boolean).join(", ");
  // A ZIP code on its own line would be a bare number, so name it.
  const cityLine = place
    ? [place, address.postalCode].filter(Boolean).join(" ")
    : address.postalCode && `ZIP ${address.postalCode}`;

  return [address.line1, address.line2, cityLine].filter((line): line is string => Boolean(line));
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** "Today", "Yesterday" or "5 days ago", counted in calendar days where the browser is. */
export function formatAddedAgo(createdAt: string, now: Date = new Date()): string {
  const added = new Date(createdAt);
  const startOf = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const days = Math.round((startOf(now).getTime() - startOf(added).getTime()) / DAY_MS);

  if (days <= 0) return "Today";
  if (days === 1) return "Yesterday";
  return `${days} days ago`;
}

/** "Street address" becomes "street address", but "ZIP code" keeps its capitals. */
const lowerFirst = (text: string) =>
  text.replace(/^\p{Lu}(?=\p{Ll})/u, (letter) => letter.toLowerCase());

/** "date of birth and street address", "date of birth, city and state". */
export function joinFieldLabels(fields: readonly CompletableField[]): string {
  const labels = fields.map((field) => lowerFirst(field.label));
  if (labels.length <= 1) return labels.join("");
  return `${labels.slice(0, -1).join(", ")} and ${labels.at(-1)}`;
}

/**
 * A short form for the list: the address parts collapse to "address" when
 * more than one is missing, so a row stays on one or two lines.
 */
export function summarizeMissingFields(fields: readonly CompletableField[]): string {
  const addressFields = fields.filter((field) => field.path.startsWith("address."));
  const parts = fields.some((field) => field.path === "dateOfBirth") ? ["date of birth"] : [];
  if (addressFields.length === 1) parts.push(lowerFirst(addressFields[0]!.label));
  if (addressFields.length > 1) parts.push("address");
  return parts.join(", ");
}
