import { z } from "zod";
import { parseIsoDate, todayIsoDate } from "./dates.js";
import { FIELD_LABELS } from "./fieldLabels.js";
import { capitalizeName } from "./names.js";
import { DEFAULT_PATIENT_STATUS, PATIENT_STATUSES, type PatientStatus } from "./status.js";
import { missingFieldErrors, type CompletenessInput } from "./statusRules.js";
import { collapseSpaces } from "./text.js";
import { US_STATE_CODES, type UsStateCode } from "./usStates.js";
import { fiveDigitZip } from "./zipCodes.js";

/**
 * The single definition of a valid patient.
 *
 * The web form uses it for instant feedback and the API uses it as the
 * authority on every write, so the two can never disagree about the rules.
 */

export const NAME_MAX_LENGTH = 100;
export const ADDRESS_LINE_MAX_LENGTH = 200;
export const CITY_MAX_LENGTH = 100;
export const MIN_DATE_OF_BIRTH = "1900-01-01";

/**
 * Characters such as NUL that no one types on purpose. They cannot be seen in
 * the app, and PostgreSQL cannot store NUL in text at all.
 */
const CONTROL_CHARACTER = /\p{Cc}/u;
const hiddenCharacterMessage = (label: string) =>
  `${label} contains a hidden character. Retype it without pasting.`;

const requiredText = (label: string, max: number) =>
  z
    .string({ error: `${label} is required.` })
    .overwrite(collapseSpaces)
    .min(1, `${label} is required.`)
    .max(max, `${label} must be ${max} characters or fewer.`)
    .refine((value) => !CONTROL_CHARACTER.test(value), hiddenCharacterMessage(label));

/** Blank text, null and a missing value all become null; anything else has its spaces tidied. */
const optionalString = z
  .string({ error: "Enter text." })
  .nullish()
  .transform((value) => {
    const text = collapseSpaces(value ?? "");
    return text === "" ? null : text;
  });

const optionalText = (label: string, max: number) =>
  optionalString
    .refine(
      (value) => value === null || value.length <= max,
      `${label} must be ${max} characters or fewer.`,
    )
    .refine(
      (value) => value === null || !CONTROL_CHARACTER.test(value),
      hiddenCharacterMessage(label),
    );

/**
 * A name typed in one case is capitalized ("maya" and "MAYA" become "Maya"),
 * as the form does when the field loses focus. Mixed case is kept as sent.
 */
const requiredName = (label: string) =>
  requiredText(label, NAME_MAX_LENGTH).transform(capitalizeName);
const optionalName = (label: string) =>
  optionalText(label, NAME_MAX_LENGTH).transform((value) => value && capitalizeName(value));

/**
 * Optional, but a real calendar date between 1900 and today when present.
 * Like every check here, it tests format only: a plausible date is accepted
 * whether or not it is the patient's real birthday.
 */
const dateOfBirthSchema = optionalString.superRefine((value, ctx) => {
  if (value === null) return;

  if (!parseIsoDate(value)) {
    ctx.addIssue({ code: "custom", message: "Enter a valid date of birth." });
    return;
  }
  // ISO dates sort alphabetically, so string comparison is a date comparison.
  if (value > todayIsoDate()) {
    ctx.addIssue({
      code: "custom",
      message: `${FIELD_LABELS.dateOfBirth} cannot be in the future.`,
    });
  } else if (value < MIN_DATE_OF_BIRTH) {
    ctx.addIssue({ code: "custom", message: `${FIELD_LABELS.dateOfBirth} cannot be before 1900.` });
  }
});

const stateCodes = new Set<string>(US_STATE_CODES);

/** Every part is optional, so a record can start with only a ZIP code. */
export const addressSchema = z.object({
  line1: optionalText(FIELD_LABELS["address.line1"], ADDRESS_LINE_MAX_LENGTH),
  line2: optionalText(FIELD_LABELS["address.line2"], ADDRESS_LINE_MAX_LENGTH),
  city: optionalText(FIELD_LABELS["address.city"], CITY_MAX_LENGTH),
  state: optionalString
    // "ca" is California: the code is matched without regard to case.
    .transform((value) => value?.toUpperCase() ?? null)
    .refine((value) => value === null || stateCodes.has(value), "Select a state from the list.")
    .transform((value) => value as UsStateCode | null),
  // Format only: 00000 is accepted. The ZIP lookup tells the provider when it knows no such code.
  postalCode: optionalString.refine(
    (value) => value === null || fiveDigitZip(value) !== null,
    "Enter a 5-digit ZIP code or ZIP+4.",
  ),
});

export type Address = z.output<typeof addressSchema>;

export const EMPTY_ADDRESS: Address = {
  line1: null,
  line2: null,
  city: null,
  state: null,
  postalCode: null,
};

const statusSchema = z.enum(PATIENT_STATUSES, { error: "Select a status." });

const patientFields = {
  firstName: requiredName(FIELD_LABELS.firstName),
  middleName: optionalName(FIELD_LABELS.middleName),
  lastName: requiredName(FIELD_LABELS.lastName),
  dateOfBirth: dateOfBirthSchema,
  address: addressSchema.nullish().transform((address) => address ?? EMPTY_ADDRESS),
};

/** The status rule: e.g. an Active patient needs a date of birth and a full address. */
function checkStatusRule(
  patient: CompletenessInput & { status: PatientStatus },
  ctx: z.RefinementCtx,
) {
  for (const [path, message] of Object.entries(missingFieldErrors(patient, patient.status))) {
    ctx.addIssue({ code: "custom", path: path.split("."), message });
  }
}

/** A new patient: without a status, they start as an Inquiry. */
export const patientInputSchema = z
  .object({ ...patientFields, status: statusSchema.default(DEFAULT_PATIENT_STATUS) })
  .superRefine(checkStatusRule);

/**
 * A full replacement of an existing patient. The status is required: falling
 * back to Inquiry here would quietly demote the patient and let them be deleted.
 * So is `version`, which says what was edited, so a save based on an old
 * version can be refused.
 */
export const patientUpdateSchema = z
  .object({
    ...patientFields,
    status: statusSchema,
    version: z.int({ error: "Send the version that was edited." }),
  })
  .superRefine(checkStatusRule);

/**
 * A change of status on its own. Any other field is refused, not ignored, so a
 * caller never believes it was saved. JSON has no `undefined`, so every extra
 * key fails the catchall and gets its own message. `z.strictObject` would report
 * them all as one error that belongs to no field.
 */
export const statusChangeSchema = z
  .object({ status: statusSchema })
  .catchall(z.undefined({ error: "Only the status can be changed here." }));

/** A patient as a client sends it: every field the user controls, nothing the server owns. */
export type PatientInput = z.output<typeof patientInputSchema>;

/** An edited patient, with the `version` the edit started from. */
export type PatientUpdate = z.output<typeof patientUpdateSchema>;

/** A patient as the API returns it. */
export interface Patient extends PatientInput {
  id: string;
  /** Goes up by one with every change to the record. */
  version: number;
  /** True once the patient has been Active, and never false again. Such a record cannot be deleted. */
  hasBeenActive: boolean;
  /** ISO 8601 timestamps in UTC, for display. */
  createdAt: string;
  updatedAt: string;
}

/** Patient ids are UUIDs, so any other value cannot name a patient. */
export function isPatientId(value: string): boolean {
  return z.uuid().safeParse(value).success;
}
