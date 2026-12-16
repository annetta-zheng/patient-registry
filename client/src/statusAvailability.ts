import {
  decideStatusChange,
  getMissingFields,
  PATIENT_STATUSES,
  type CompletenessInput,
  type PatientStatus,
} from "@patient-records/shared";
import { joinFieldLabels } from "./patientDisplay";

/**
 * The statuses to offer: the saved status and those it can change to, from the
 * shared table. A patient who is not saved yet can start in any of them.
 */
function offeredStatuses(savedStatus: PatientStatus | undefined) {
  return PATIENT_STATUSES.filter(
    (status) => !savedStatus || decideStatusChange(savedStatus, status).allowed,
  );
}

/**
 * The offered statuses as select options, disabled while the record lacks
 * something they need. The API applies the same two shared rules.
 */
export function statusOptions(record: CompletenessInput, savedStatus?: PatientStatus) {
  return offeredStatuses(savedStatus).map((status) => ({
    value: status,
    label: status,
    disabled: getMissingFields(record, status).length > 0,
  }));
}

/** Why an offered status is disabled: "Active needs a date of birth and street address first." */
export function explainUnavailableStatus(
  record: CompletenessInput,
  savedStatus?: PatientStatus,
): string | null {
  const blocked = offeredStatuses(savedStatus)
    .map((status) => ({ status, missing: getMissingFields(record, status) }))
    .filter(({ missing }) => missing.length > 0);
  if (blocked.length === 0) return null;

  return blocked
    .map(({ status, missing }) => `${status} needs a ${joinFieldLabels(missing)} first.`)
    .join(" ");
}
