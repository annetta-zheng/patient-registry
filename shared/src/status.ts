/**
 * Where a patient is in their relationship with the practice.
 * The order here is the order of the patient journey and is used for display.
 */
export const PATIENT_STATUSES = ["Inquiry", "Onboarding", "Active", "Churned"] as const;

export type PatientStatus = (typeof PATIENT_STATUSES)[number];

/** A new record starts as an Inquiry unless the provider picks another status. */
export const DEFAULT_PATIENT_STATUS: PatientStatus = "Inquiry";

/** What each status means, in the words the app shows beside it. */
export const STATUS_DESCRIPTIONS: Record<PatientStatus, string> = {
  Inquiry: "Has asked about care but has not started.",
  Onboarding: "Intake and paperwork are in progress.",
  Active: "Currently receiving care.",
  Churned: "No longer receiving care.",
};
