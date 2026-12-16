import { MantineProvider } from "@mantine/core";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render } from "@testing-library/react";
import type { ReactElement } from "react";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { vi } from "vitest";
import { setsHasBeenActive, type Patient } from "@patient-records/shared";

/** Renders a component inside the providers the real app gives it. */
export function renderWithProviders(ui: ReactElement, { route = "/" } = {}) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  // A data router, like the app's own, so hooks that need one (useBlocker) work in tests.
  const router = createMemoryRouter([{ path: "*", element: ui }], { initialEntries: [route] });

  return render(
    // env="test" turns off transitions and portals, as Mantine recommends for tests.
    <MantineProvider env="test">
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>
    </MantineProvider>,
  );
}

type Route = (url: URL, method: string) => { status?: number; body: unknown } | undefined;

/**
 * Replaces `fetch` with a stand-in for the API. `route` returns the response
 * for a URL and method; anything it does not handle fails the test loudly.
 */
export function mockApi(route: Route) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input), "http://localhost");
    const response = route(url, init?.method ?? "GET");
    if (!response) throw new Error(`Unexpected request: ${url.pathname}${url.search}`);

    const status = response.status ?? 200;
    // A 204 No Content response cannot carry a body.
    return new Response(status === 204 ? null : JSON.stringify(response.body), {
      status,
      headers: { "Content-Type": "application/json" },
    });
  });
  vi.stubGlobal("fetch", fetchMock);

  /** The URLs requested so far, as "path?query" strings. */
  const requests = () =>
    fetchMock.mock.calls.map(([input]) => {
      const url = new URL(String(input), "http://localhost");
      return `${url.pathname}${url.search}`;
    });

  return { fetchMock, requests };
}

export function buildPatient(overrides: Partial<Patient> = {}): Patient {
  const status = overrides.status ?? "Active";
  return {
    id: "0b9f6c1e-3d2a-4a57-9c1b-7e5f2d8a4c10",
    firstName: "Maya",
    middleName: "Elise",
    lastName: "Okafor",
    dateOfBirth: "1988-04-17",
    status,
    address: {
      line1: "412 Alder St",
      line2: "Apt 3B",
      city: "Portland",
      state: "OR",
      postalCode: "97205",
    },
    version: 1,
    // As the API would have set it for a patient added with this status.
    hasBeenActive: setsHasBeenActive(status, true),
    createdAt: "2026-12-01T17:00:00.000Z",
    updatedAt: "2026-12-01T17:00:00.000Z",
    ...overrides,
  };
}
