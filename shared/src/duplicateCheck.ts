import { z } from "zod";
import { patientInputSchema, type Patient, type PatientInput } from "./patient.js";

const patientFields = patientInputSchema.shape;

/**
 * What a possible duplicate is matched on: the same first name, last name and
 * date of birth, tidied as a save would tidy them and compared without regard
 * to case. A record without a date of birth is not checked. It is a warning
 * only: two patients can share a name and a birthday, so a save is never refused.
 */
export const duplicateCheckSchema = z.object({
  firstName: patientFields.firstName,
  lastName: patientFields.lastName,
  dateOfBirth: patientFields.dateOfBirth,
  /** The patient being edited, who is not a duplicate of themselves. */
  excludeId: z.uuid({ error: "Enter a patient id." }).optional(),
});

/** What the form sends: any patient fields, plus the id of the patient being edited. */
export type DuplicateCheck = z.input<typeof duplicateCheckSchema>;

/** What makes two records look like the same patient. */
export type PatientIdentity = Pick<PatientInput, "firstName" | "lastName" | "dateOfBirth">;

/**
 * The duplicate rule: what to look for among existing patients before saving
 * `patient`, or null when there is nothing to check. A blank date of birth
 * leaves nothing reliable to match on, and a name and date of birth that are
 * already `confirmed` need no second look.
 */
export function identityToCheck(patient: PatientIdentity, confirmed?: PatientIdentity) {
  const { firstName, lastName, dateOfBirth } = patient;
  if (!dateOfBirth) return null;

  const isUnchanged =
    firstName === confirmed?.firstName &&
    lastName === confirmed.lastName &&
    dateOfBirth === confirmed.dateOfBirth;
  return isUnchanged ? null : { firstName, lastName, dateOfBirth };
}

export interface DuplicateCheckResponse {
  /** Existing patients with the same name and date of birth, oldest first. */
  matches: Patient[];
}
