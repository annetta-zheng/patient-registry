/**
 * What can be done to a patient, and the business rules that decide it.
 *
 * Each operation applies the rules from the shared package (what Active
 * requires, which status can follow which, which patient can be deleted) and answers
 * with a named result.
 * A refusal is a value, not an exception, so the caller has to handle every
 * outcome. Nothing here knows about HTTP; the routes turn results into status
 * codes and the shared error format.
 */
import {
  decideDelete,
  decideStatusChange,
  duplicateCheckSchema,
  identityToCheck,
  isPatientId,
  missingFieldErrors,
  patientInputSchema,
  patientListQuerySchema,
  patientUpdateSchema,
  setsHasBeenActive,
  statusChangeSchema,
  toFieldErrors,
  type FieldErrors,
  type Patient,
  type PatientListResponse,
  type PatientStatus,
} from "@patient-records/shared";
import type { PatientRepository } from "./patientRepository.js";

export type NotFound = { outcome: "not-found" };
export type Invalid = { outcome: "invalid"; message: string; fields: FieldErrors };
export type NotDeletable = { outcome: "not-deletable"; reason: string };
export type Outdated = { outcome: "outdated"; reason: string };

/** Every way the service can refuse a request. */
export type Refusal = NotFound | Invalid | NotDeletable | Outdated;

type Updated = { outcome: "updated"; patient: Patient };

const NOT_FOUND: NotFound = { outcome: "not-found" };
const OUTDATED: Outdated = {
  outcome: "outdated",
  reason: "This patient was changed after you opened it. Load the latest version and try again.",
};

function invalid(fields: FieldErrors, message = "Some fields are invalid."): Invalid {
  return { outcome: "invalid", message, fields };
}

/** What the repository did with a change, as the service's own result. */
function toUpdateResult<R extends Refusal>(
  result: { patient: Patient } | { refusal: R } | null,
): Updated | R | NotFound {
  if (!result) return NOT_FOUND;
  return "refusal" in result ? result.refusal : { outcome: "updated", patient: result.patient };
}

/** The table of allowed moves, applied to the status a patient has now. */
function refuseStatusChange(current: Patient, status: PatientStatus): Invalid | null {
  const decision = decideStatusChange(current.status, status);
  return decision.allowed ? null : invalid({ status: decision.reason });
}

/** What the schemas check on a whole record, for a change that sends only the status. */
function refuseIncomplete(current: Patient, status: PatientStatus): Invalid | null {
  const fields = missingFieldErrors(current, status);
  return Object.keys(fields).length > 0 ? invalid(fields) : null;
}

/** Everything the app can do to patients. The repository stays inside, out of the caller's reach. */
export type PatientService = ReturnType<typeof createPatientService>;

export function createPatientService(repository: PatientRepository) {
  async function list(
    query: unknown,
  ): Promise<{ outcome: "listed"; page: PatientListResponse } | Invalid> {
    const parsed = patientListQuerySchema.safeParse(query);
    if (!parsed.success) {
      return invalid(toFieldErrors(parsed.error), "Some query parameters are invalid.");
    }

    const { page, pageSize } = parsed.data;
    const found = await repository.list(parsed.data);
    return { outcome: "listed", page: { ...found, page, pageSize } };
  }

  async function get(id: string): Promise<{ outcome: "found"; patient: Patient } | NotFound> {
    // An id that is not a UUID cannot belong to any patient, so it is not found rather than invalid.
    const patient = isPatientId(id) ? await repository.findById(id) : null;
    return patient ? { outcome: "found", patient } : NOT_FOUND;
  }

  /**
   * Existing patients that the given one may duplicate, for the form to warn
   * about. Only a warning: create and update never refuse a duplicate.
   */
  async function findPossibleDuplicates(
    input: unknown,
  ): Promise<{ outcome: "checked"; matches: Patient[] } | Invalid> {
    const parsed = duplicateCheckSchema.safeParse(input);
    if (!parsed.success) return invalid(toFieldErrors(parsed.error));

    const identity = identityToCheck(parsed.data);
    if (!identity) return { outcome: "checked", matches: [] };

    const { excludeId } = parsed.data;
    return {
      outcome: "checked",
      matches: await repository.findPossibleDuplicates({ ...identity, excludeId }),
    };
  }

  /**
   * The schemas used by `create` and `update` apply the status rule as well as
   * each field's format, so an Active patient without a date of birth or a full
   * address is refused with a message per missing field.
   */
  async function create(
    input: unknown,
  ): Promise<{ outcome: "created"; patient: Patient } | Invalid> {
    const parsed = patientInputSchema.safeParse(input);
    if (!parsed.success) return invalid(toFieldErrors(parsed.error));

    const hasBeenActive = setsHasBeenActive(parsed.data.status, true);
    return {
      outcome: "created",
      patient: await repository.create({ ...parsed.data, hasBeenActive }),
    };
  }

  /**
   * Replaces the whole record: an optional field that `input` leaves out is
   * cleared. The status cannot be left out. Refused as outdated when the patient
   * has changed since the version the edit started from, so no one's work is lost.
   */
  async function update(
    id: string,
    input: unknown,
  ): Promise<Updated | NotFound | Invalid | Outdated> {
    if (!isPatientId(id)) return NOT_FOUND;

    const parsed = patientUpdateSchema.safeParse(input);
    if (!parsed.success) return invalid(toFieldErrors(parsed.error));

    const { version, ...patient } = parsed.data;
    const hasBeenActive = setsHasBeenActive(patient.status, false);
    const result = await repository.update(
      id,
      { ...patient, hasBeenActive },
      (current): Invalid | Outdated | null => {
        if (current.version !== version) return OUTDATED;
        return refuseStatusChange(current, patient.status);
      },
    );
    return toUpdateResult(result);
  }

  /** Moves a patient to another status and touches nothing else. */
  async function changeStatus(id: string, input: unknown): Promise<Updated | NotFound | Invalid> {
    if (!isPatientId(id)) return NOT_FOUND;

    const parsed = statusChangeSchema.safeParse(input);
    if (!parsed.success) return invalid(toFieldErrors(parsed.error));

    const { status } = parsed.data;
    const result = await repository.updateStatus(
      id,
      { status, hasBeenActive: setsHasBeenActive(status, false) },
      (current) => refuseStatusChange(current, status) ?? refuseIncomplete(current, status),
    );
    return toUpdateResult(result);
  }

  /** Deletes a patient if the delete rule allows it, or says why not. */
  async function remove(id: string): Promise<{ outcome: "deleted" } | NotFound | NotDeletable> {
    if (!isPatientId(id)) return NOT_FOUND;

    const result = await repository.delete(id, (current): NotDeletable | null => {
      const decision = decideDelete(current);
      return decision.allowed ? null : { outcome: "not-deletable", reason: decision.reason };
    });
    if (!result) return NOT_FOUND;
    return "refusal" in result ? result.refusal : { outcome: "deleted" };
  }

  return { list, get, findPossibleDuplicates, create, update, changeStatus, remove };
}
