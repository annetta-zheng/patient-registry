import type { ApiErrorBody, FieldErrors } from "@patient-records/shared";

/** A failed API call, with a message that is safe to show to the user. */
export class ApiError extends Error {
  constructor(
    message: string,
    /** HTTP status, or 0 when the server could not be reached at all. */
    readonly status: number,
    readonly code?: ApiErrorBody["error"]["code"],
    /** Per-field messages for validation errors, keyed like "address.postalCode". */
    readonly fields?: FieldErrors,
  ) {
    super(message);
    this.name = "ApiError";
  }

  get isNotFound(): boolean {
    return this.status === 404;
  }
}

/**
 * What to tell the user about a failed call. A validation error's own message
 * is general ("Some fields are invalid."), so the field messages, which say
 * what to fix, are shown instead when there are any.
 */
export function describeError(error: Error): string {
  const fieldMessages = error instanceof ApiError ? Object.values(error.fields ?? {}) : [];
  return fieldMessages.length > 0 ? fieldMessages.join(" ") : error.message;
}

function isApiErrorBody(body: unknown): body is ApiErrorBody {
  return (
    typeof body === "object" &&
    body !== null &&
    "error" in body &&
    typeof (body as ApiErrorBody).error?.message === "string"
  );
}

/** Calls the API and returns the parsed JSON body, or throws an `ApiError`. */
export async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, {
      ...init,
      headers: {
        Accept: "application/json",
        ...(init.body ? { "Content-Type": "application/json" } : {}),
        ...init.headers,
      },
    });
  } catch {
    throw new ApiError("Could not reach the server. Check your connection and try again.", 0);
  }

  if (response.status === 204) return undefined as T;

  const body: unknown = await response.json().catch(() => null);

  if (!response.ok) {
    if (isApiErrorBody(body)) {
      throw new ApiError(body.error.message, response.status, body.error.code, body.error.fields);
    }
    throw new ApiError("Something went wrong. Please try again.", response.status);
  }

  return body as T;
}
