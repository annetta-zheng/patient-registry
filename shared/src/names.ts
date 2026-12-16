import { collapseSpaces } from "./text.js";

/**
 * The name parts of a patient. Written out here rather than taken from the
 * patient schema, because that schema uses `capitalizeName` below.
 */
interface PatientName {
  firstName: string;
  middleName: string | null;
  lastName: string;
}

/** "Maya Elise Okafor", skipping the middle name when there is none. */
export function formatFullName(patient: PatientName): string {
  return [patient.firstName, patient.middleName, patient.lastName].filter(Boolean).join(" ");
}

/** "Okafor, Maya E." for lists sorted by last name. */
export function formatListName(patient: PatientName): string {
  const middleInitial = patient.middleName ? ` ${patient.middleName.charAt(0)}.` : "";
  return `${patient.lastName}, ${patient.firstName}${middleInitial}`;
}

const HAS_LOWERCASE = /\p{Ll}/u;
const HAS_UPPERCASE = /\p{Lu}/u;
/** A letter at the start, or after a space, hyphen or apostrophe. */
const FIRST_LETTERS = /(^|[\s'’-])(\p{L})/gu;

/**
 * Capitalises a name that was typed without attention to case:
 * "maya" and "MAYA" become "Maya", "o'brien-smith" becomes "O'Brien-Smith".
 *
 * A name typed in mixed case ("McDonald", "de la Cruz", "DeShawn") is taken as
 * deliberate and returned as typed, because no rule gets every name right.
 * One- and two-letter capitals ("J", "JD") are also left alone.
 */
export function capitalizeName(value: string): string {
  const name = collapseSpaces(value);

  const hasLowercase = HAS_LOWERCASE.test(name);
  const hasUppercase = HAS_UPPERCASE.test(name);
  const isMixedCase = hasLowercase && hasUppercase;
  const isShortCapitals = !hasLowercase && name.length <= 2;
  if (isMixedCase || isShortCapitals) return name;

  return name
    .toLowerCase()
    .replace(
      FIRST_LETTERS,
      (_match, before: string, letter: string) => before + letter.toUpperCase(),
    );
}
