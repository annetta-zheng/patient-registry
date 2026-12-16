import type { ErrorRequestHandler, RequestHandler } from "express";
import type { ApiErrorBody, FieldErrors } from "@patient-records/shared";

type ErrorCode = ApiErrorBody["error"]["code"];

/** An error with a status code and a message that is safe to show to the client. */
class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: ErrorCode,
    message: string,
    readonly fields?: FieldErrors,
  ) {
    super(message);
    this.name = "HttpError";
  }

  toBody(): ApiErrorBody {
    return {
      error: {
        code: this.code,
        message: this.message,
        ...(this.fields ? { fields: this.fields } : {}),
      },
    };
  }
}

export const validationError = (fields: FieldErrors, message: string) =>
  new HttpError(400, "VALIDATION_ERROR", message, fields);

export const badRequest = (message: string) => new HttpError(400, "BAD_REQUEST", message);

export const notFound = (message: string) => new HttpError(404, "NOT_FOUND", message);

/** Has its own code so that the form can tell it from any other 404. */
export const zipCodeNotFound = () =>
  new HttpError(404, "ZIP_CODE_NOT_FOUND", "No city found for that ZIP code.");

/** The request is valid, but the record's current state does not allow it. */
export const conflict = (message: string) => new HttpError(409, "CONFLICT", message);

/** Has its own code so that the form can tell it from any other 409, and merge the two edits. */
export const outdatedVersion = (message: string) => new HttpError(409, "OUTDATED_VERSION", message);

/** Any `/api` path that no route handled. */
export const apiNotFoundHandler: RequestHandler = (req, _res, next) => {
  next(notFound(`No API route matches ${req.method} ${req.path}.`));
};

/** Turns every error into the one JSON error shape. Unknown errors never leak details. */
export const errorHandler: ErrorRequestHandler = (error, _req, res, _next) => {
  if (error instanceof HttpError) {
    res.status(error.status).json(error.toBody());
    return;
  }

  // Errors raised by express.json() carry a `type` describing what went wrong.
  const bodyParserType = (error as { type?: string } | null)?.type;
  if (bodyParserType === "entity.parse.failed") {
    res.status(400).json(badRequest("Request body is not valid JSON.").toBody());
    return;
  }
  if (bodyParserType === "entity.too.large") {
    res
      .status(413)
      .json(new HttpError(413, "PAYLOAD_TOO_LARGE", "Request body is too large.").toBody());
    return;
  }

  console.error(error);
  res
    .status(500)
    .json(new HttpError(500, "INTERNAL_ERROR", "Something went wrong. Please try again.").toBody());
};
