import { DEFAULT_PATIENT_STATUS, type Patient, type PatientStatus } from "@patient-records/shared";

/** What the inputs hold while editing: always strings, with "" for an empty field. */
export interface PatientFormValues {
  firstName: string;
  middleName: string;
  lastName: string;
  dateOfBirth: string;
  status: PatientStatus;
  address: {
    line1: string;
    line2: string;
    city: string;
    state: string;
    postalCode: string;
  };
}

/** What the form starts with: the saved patient, or an empty new one. */
export function toFormValues(patient?: Patient): PatientFormValues {
  return {
    firstName: patient?.firstName ?? "",
    middleName: patient?.middleName ?? "",
    lastName: patient?.lastName ?? "",
    dateOfBirth: patient?.dateOfBirth ?? "",
    status: patient?.status ?? DEFAULT_PATIENT_STATUS,
    address: {
      line1: patient?.address.line1 ?? "",
      line2: patient?.address.line2 ?? "",
      city: patient?.address.city ?? "",
      state: patient?.address.state ?? "",
      postalCode: patient?.address.postalCode ?? "",
    },
  };
}
