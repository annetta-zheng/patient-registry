import { badRequest } from "./errors.js";

/** Guards against a missing body or a JSON value that is not an object (null, a list, a string). */
export function requireJsonObject(body: unknown): Record<string, unknown> {
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    throw badRequest("Request body must be a JSON object.");
  }
  return body as Record<string, unknown>;
}
