import {
  decideStatusChange,
  getMissingFields,
  type Address,
  type Patient,
  type PatientInput,
} from "@patient-records/shared";
import { joinFieldLabels } from "./patientDisplay";

export type EditField = keyof PatientInput;

/**
 * The fields two edits can change independently, and whether the status rules
 * look at each. A new patient field is added here and nowhere else in the
 * merge; leaving it out does not compile. The address is one field on purpose:
 * one edit's street with another's city would be an address nobody entered.
 */
const IN_STATUS_RULES: Record<EditField, boolean> = {
  firstName: false,
  middleName: false,
  lastName: false,
  dateOfBirth: true,
  status: true,
  address: true,
};
const FIELDS = Object.keys(IN_STATUS_RULES) as EditField[];

function isSame(a: PatientInput[EditField], b: PatientInput[EditField]): boolean {
  if (a === null || b === null || typeof a === "string" || typeof b === "string") return a === b;
  return (Object.keys(a) as (keyof Address)[]).every((part) => a[part] === b[part]);
}

/** The editable fields of `patient`, with the given ones taken from `source`. */
export function takeFields(
  patient: PatientInput,
  source: PatientInput,
  fields: readonly EditField[],
): PatientInput {
  return Object.fromEntries(
    FIELDS.map((field) => [field, (fields.includes(field) ? source : patient)[field]]),
  ) as PatientInput;
}

/** Which status rule stops `record` from being saved over `theirs`, or null when none does. */
export function explainStatusClash(record: PatientInput, theirs: Patient): string | null {
  const move = decideStatusChange(theirs.status, record.status);
  if (!move.allowed) return move.reason;

  const missing = getMissingFields(record, record.status);
  return missing.length > 0 ? `${record.status} needs a ${joinFieldLabels(missing)}.` : null;
}

/**
 * A three-way merge, as git does it. `mine` and `theirs` both started from
 * `base`: a field only one of us changed takes that change, and a field we both
 * changed to different values is a conflict for the provider to settle.
 *
 * Separate changes can also clash through the status rules: I clear the date
 * of birth while they set Active. If settling every conflict their way would
 * still break a rule, the fields of that rule are conflicts too, so choosing
 * theirs throughout can always be saved. `merged` holds my value for every
 * conflict until it is settled.
 */
export function mergeEdits(
  base: Patient,
  mine: PatientInput,
  theirs: Patient,
): { merged: PatientInput; conflicts: EditField[] } {
  const iChanged = FIELDS.filter((field) => !isSame(base[field], mine[field]));
  const weDiffer = FIELDS.filter((field) => !isSame(mine[field], theirs[field]));
  const bothChanged = weDiffer.filter(
    (field) => iChanged.includes(field) && !isSame(base[field], theirs[field]),
  );

  const keepingMine = takeFields(theirs, mine, iChanged);
  const keepingTheirs = takeFields(keepingMine, theirs, bothChanged);
  const rulesClash = explainStatusClash(keepingTheirs, theirs) !== null;

  const conflicts = weDiffer.filter(
    (field) => bothChanged.includes(field) || (rulesClash && IN_STATUS_RULES[field]),
  );
  return { merged: takeFields(keepingMine, mine, conflicts), conflicts };
}
