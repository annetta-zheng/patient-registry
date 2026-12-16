import { describe, expect, it, vi } from "vitest";
import { ApiError, describeError, request } from "./http";

function stubFetch(response: Response | Error) {
  const fetchMock = vi.fn(async () => {
    if (response instanceof Error) throw response;
    return response;
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

/** Runs `call` and returns what it threw. */
async function failureOf(call: Promise<unknown>): Promise<ApiError> {
  const error = await call.then(
    () => undefined,
    (thrown: unknown) => thrown,
  );
  expect(error).toBeInstanceOf(ApiError);
  return error as ApiError;
}

describe("request", () => {
  it("turns no connection into status 0 and a message the provider can act on", async () => {
    stubFetch(new TypeError("Failed to fetch"));

    const error = await failureOf(request("/api/patients"));

    expect(error.status).toBe(0);
    expect(error.message).toBe("Could not reach the server. Check your connection and try again.");
  });

  it("keeps the server's code and field messages", async () => {
    const body = {
      error: {
        code: "VALIDATION_ERROR",
        message: "Some fields are invalid.",
        fields: { lastName: "Last name is required." },
      },
    };
    stubFetch(new Response(JSON.stringify(body), { status: 400 }));

    const error = await failureOf(request("/api/patients", { method: "POST", body: "{}" }));

    expect(error).toMatchObject({
      status: 400,
      code: "VALIDATION_ERROR",
      fields: body.error.fields,
    });
    expect(describeError(error)).toBe("Last name is required.");
  });

  it("shows a general message when an error is not in the API's format, such as a proxy page", async () => {
    stubFetch(new Response("<html>502 Bad Gateway</html>", { status: 502 }));

    const error = await failureOf(request("/api/patients"));

    expect(error.status).toBe(502);
    expect(error.message).toBe("Something went wrong. Please try again.");
    expect(describeError(error)).toBe("Something went wrong. Please try again.");
  });

  it("returns nothing for 204 No Content", async () => {
    stubFetch(new Response(null, { status: 204 }));

    await expect(request("/api/patients/1", { method: "DELETE" })).resolves.toBeUndefined();
  });

  it("says it sends JSON only when there is a body", async () => {
    const fetchMock = stubFetch(new Response("{}", { status: 200 }));

    await request("/api/patients");
    await request("/api/patients", { method: "POST", body: "{}" });

    const headers = fetchMock.mock.calls.map(
      (call) => (call as unknown as [string, RequestInit])[1].headers,
    );
    expect(headers[0]).not.toHaveProperty("Content-Type");
    expect(headers[1]).toHaveProperty("Content-Type", "application/json");
  });
});
