import { describe, expect, it } from "vitest";
import { ApiError } from "./http";
import { createQueryClient } from "./queryClient";

const retry = createQueryClient().getDefaultOptions().queries?.retry as (
  failureCount: number,
  error: unknown,
) => boolean;

describe("query retries", () => {
  it.each([
    ["no connection", new ApiError("Could not reach the server.", 0)],
    ["a server error", new ApiError("Something went wrong.", 500)],
  ])("tries again after %s, at most twice", (_, error) => {
    expect(retry(0, error)).toBe(true);
    expect(retry(1, error)).toBe(true);
    expect(retry(2, error)).toBe(false);
  });

  it.each([400, 404, 409])("does not try again when the server answered %i", (status) => {
    // A missing patient shows "Patient not found" at once instead of after retries.
    expect(retry(0, new ApiError("No.", status))).toBe(false);
  });
});
