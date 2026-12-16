import type { FieldErrors } from "./apiErrors.js";
import { FIELD_LABELS } from "./fieldLabels.js";
import { PATIENT_STATUSES, type PatientStatus } from "./status.js";

/**
 * Product rules that depend on a patient's status. They live here so the API
 * enforces them and the web app explains them from one definition.
 *
 * Why: a family inquiry arrives with little more than a name and a ZIP code,
 * and some inquiries are junk. So a record may be saved with only a name and
 * filled in as the family moves through onboarding, but a patient receiving
 * care (Active) must have a date of birth and a full address. Only an Inquiry
 * who has never been Active can be deleted, so that junk can be removed and the
 * record of a patient who received care cannot.
 */

/**
 * A field a status can require, by its dotted path in a patient record, in the
 * order the form shows them. ZIP code comes before city and state because it
 * fills them in. A client test keeps this order and the form's the same.
 */
export const COMPLETABLE_FIELDS = [
  { path: "dateOfBirth", label: FIELD_LABELS.dateOfBirth },
  { path: "address.line1", label: FIELD_LABELS["address.line1"] },
  { path: "address.postalCode", label: FIELD_LABELS["address.postalCode"] },
  { path: "address.city", label: FIELD_LABELS["address.city"] },
  { path: "address.state", label: FIELD_LABELS["address.state"] },
] as const;

export type CompletableField = (typeof COMPLETABLE_FIELDS)[number];
export type CompletableFieldPath = CompletableField["path"];

/** The status of a patient receiving care, and the only one that needs a complete record. */
export const IN_CARE_STATUS: PatientStatus = "Active";

/** The status of a closed record. */
const CLOSED_STATUS: PatientStatus = "Churned";

/**
 * Whether saving a patient with `status` sets `hasBeenActive`, which is never
 * cleared afterwards. Becoming Active always does. So does a record first
 * entered as Churned, because by default a churned patient was once Active. A
 * patient who goes from Onboarding to Churned left before care started, so
 * that change does not.
 */
export function setsHasBeenActive(status: PatientStatus, isNewRecord: boolean): boolean {
  return status === IN_CARE_STATUS || (isNewRecord && status === CLOSED_STATUS);
}

/** What each status needs before a patient can have it. */
const REQUIRED_FOR_STATUS: Record<PatientStatus, readonly CompletableFieldPath[]> = {
  Inquiry: [],
  Onboarding: [],
  Active: COMPLETABLE_FIELDS.map((field) => field.path),
  Churned: [],
};

/**
 * The minimum a record needs for the completeness check. Form values (with ""
 * for an empty input) and API records (with null) both fit.
 */
export interface CompletenessInput {
  dateOfBirth?: string | null;
  address?: {
    line1?: string | null;
    city?: string | null;
    state?: string | null;
    postalCode?: string | null;
  } | null;
}

function valueAt(
  patient: CompletenessInput,
  path: CompletableFieldPath,
): string | null | undefined {
  switch (path) {
    case "dateOfBirth":
      return patient.dateOfBirth;
    case "address.line1":
      return patient.address?.line1;
    case "address.city":
      return patient.address?.city;
    case "address.state":
      return patient.address?.state;
    case "address.postalCode":
      return patient.address?.postalCode;
  }
}

const isBlank = (value: string | null | undefined) => !value || value.trim() === "";

/**
 * The fields `patient` still needs before it can have `status`, in form order.
 * An empty list means the status is allowed. This checks presence only; the
 * format of each value is the validation schema's job.
 */
export function getMissingFields(
  patient: CompletenessInput,
  status: PatientStatus,
): CompletableField[] {
  const required = REQUIRED_FOR_STATUS[status];
  return COMPLETABLE_FIELDS.filter(
    (field) => required.includes(field.path) && isBlank(valueAt(patient, field.path)),
  );
}

/**
 * The same check as `getMissingFields`, as a message per missing field keyed by
 * its dotted path. Every refusal of an incomplete record gets its errors here.
 */
export function missingFieldErrors(patient: CompletenessInput, status: PatientStatus): FieldErrors {
  return Object.fromEntries(
    getMissingFields(patient, status).map((field) => [
      field.path,
      `${field.label} is required for ${status} status.`,
    ]),
  );
}

/** Whether something may be done to a patient and, when not, the reason to show. */
export type Decision = { allowed: true } | { allowed: false; reason: string };

/**
 * Why a patient with each status cannot be deleted, or null when the status
 * allows it. The API sends the reason with its 409, and the patient page shows
 * it instead of a Delete button.
 */
const KEPT_RECORD_REASONS: Record<PatientStatus, string | null> = {
  Inquiry: null,
  Onboarding:
    "Only an Inquiry can be deleted. This family has started onboarding, so the record is kept: to close it, change the status to Churned.",
  Active:
    "Only an Inquiry can be deleted. This patient is receiving care, so the record is kept: to close it, change the status to Churned.",
  Churned: "Only an Inquiry can be deleted. This record is already closed as Churned and is kept.",
};

/** Why an Inquiry who was once Active is kept, although other inquiries can be deleted. */
const WAS_ACTIVE_REASON =
  "This patient has been Active, so the record is kept even as an Inquiry: to close it, change the status to Onboarding and then to Churned.";

/** The statuses a patient can be deleted in, provided they have never been Active. */
export const DELETABLE_STATUSES: readonly PatientStatus[] = PATIENT_STATUSES.filter(
  (status) => KEPT_RECORD_REASONS[status] === null,
);

/**
 * Whether a patient may be deleted: only an Inquiry who has never been Active.
 * The status alone is not enough, because the undo moves can bring an Active
 * patient back to Inquiry, and the record of a patient who received care is kept.
 */
export function decideDelete(patient: { status: PatientStatus; hasBeenActive: boolean }): Decision {
  const reason =
    KEPT_RECORD_REASONS[patient.status] ?? (patient.hasBeenActive ? WAS_ACTIVE_REASON : null);
  return reason === null ? { allowed: true } : { allowed: false, reason };
}

/**
 * The statuses each status can change to: the one table of allowed moves.
 * Every move between neighbours can be made and undone; the only moves left
 * out are the four that skip Onboarding to or from Inquiry. The README draws
 * this table as a diagram, and a test keeps the two the same.
 */
const NEXT_STATUSES: Record<PatientStatus, readonly PatientStatus[]> = {
  Inquiry: ["Onboarding"],
  Onboarding: ["Active", "Churned", "Inquiry"],
  Active: ["Churned", "Onboarding"],
  Churned: ["Onboarding", "Active"],
};

/** How a refusal names a patient with each status. */
const WITH_STATUS: Record<PatientStatus, string> = {
  Inquiry: "An Inquiry",
  Onboarding: "An Onboarding patient",
  Active: "An Active patient",
  Churned: "A Churned patient",
};

/**
 * Whether a patient may go from one status to another. Keeping the same status
 * is not a move, so it is always allowed. What the new status requires of the
 * record is a separate question: see `getMissingFields`.
 */
export function decideStatusChange(from: PatientStatus, to: PatientStatus): Decision {
  const next = NEXT_STATUSES[from];
  if (from === to || next.includes(to)) return { allowed: true };

  const deleteHint = DELETABLE_STATUSES.includes(from)
    ? " To remove one that went nowhere, delete it."
    : "";
  return {
    allowed: false,
    reason: `${WITH_STATUS[from]} can only move to ${next.join(" or ")}.${deleteHint}`,
  };
}
