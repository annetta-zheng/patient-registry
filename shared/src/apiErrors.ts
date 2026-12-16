import type { z } from "zod";

export type FieldErrors = Record<string, string>;

/** Shape of every error the API returns. */
export interface ApiErrorBody {
  error: {
    code:
      | "VALIDATION_ERROR"
      | "BAD_REQUEST"
      | "PAYLOAD_TOO_LARGE"
      | "NOT_FOUND"
      | "ZIP_CODE_NOT_FOUND"
      | "CONFLICT"
      | "OUTDATED_VERSION"
      | "INTERNAL_ERROR";
    message: string;
    /** Present for validation errors. Keys are dotted field paths such as "address.postalCode". */
    fields?: FieldErrors;
  };
}

/** Flattens a Zod error to one message per field, keyed by dotted path. The first message wins. */
export function toFieldErrors(error: z.ZodError): FieldErrors {
  const fields: FieldErrors = {};
  for (const issue of error.issues) {
    const path = issue.path.join(".");
    if (!(path in fields)) fields[path] = issue.message;
  }
  return fields;
}
