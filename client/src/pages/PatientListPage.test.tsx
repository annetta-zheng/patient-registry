import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Route, Routes } from "react-router-dom";
import { describe, expect, it } from "vitest";
import type { Patient, PatientListResponse } from "@patient-records/shared";
import { buildPatient, mockApi, renderWithProviders } from "../test/utils";
import { PatientListPage } from "./PatientListPage";

const page = (
  data: Patient[],
  total = data.length,
  statusCounts: PatientListResponse["statusCounts"] = {
    Inquiry: 0,
    Onboarding: 0,
    Active: 0,
    Churned: 0,
  },
): { body: PatientListResponse } => ({
  body: { data, page: 1, pageSize: 25, total, statusCounts },
});

const maya = buildPatient();
const daniel = buildPatient({
  id: "7c1d3f52-9a4e-4b6f-8d21-0e5a6b7c8d90",
  firstName: "Daniel",
  middleName: null,
  lastName: "Nguyen",
  status: "Inquiry",
});

const renderList = (route = "/patients") => renderWithProviders(<PatientListPage />, { route });

describe("PatientListPage", () => {
  it("lists patients with their status written out", async () => {
    mockApi((url) => (url.pathname === "/api/patients" ? page([daniel, maya]) : undefined));
    renderList();

    const mayaRow = (await screen.findByRole("link", { name: "Okafor, Maya E." })).closest("tr")!;
    expect(within(mayaRow).getByText("Active")).toBeInTheDocument();
    expect(within(mayaRow).getByText("Apr 17, 1988")).toBeInTheDocument();
    expect(within(mayaRow).getByText("Portland, OR")).toBeInTheDocument();

    expect(screen.getByRole("link", { name: "Nguyen, Daniel" })).toHaveAttribute(
      "href",
      `/patients/${daniel.id}`,
    );
    expect(screen.getByText("Showing 1 to 2 of 2 patients")).toBeInTheDocument();
  });

  it("shows what an incomplete record is missing, and never an empty value", async () => {
    const inquiry = buildPatient({
      id: "5e2c1a40-8b7d-4f3e-9a6c-1d2e3f4a5b6c",
      firstName: "Jordan",
      middleName: null,
      lastName: "Reyes",
      dateOfBirth: null,
      status: "Inquiry",
      address: { line1: null, line2: null, city: null, state: null, postalCode: "97205" },
      createdAt: new Date().toISOString(),
    });
    mockApi(() => page([inquiry, maya]));
    renderList();

    const row = (await screen.findByRole("link", { name: "Reyes, Jordan" })).closest("tr")!;
    expect(within(row).getByText("Missing date of birth, address")).toBeInTheDocument();
    expect(within(row).getByText("Not recorded")).toBeInTheDocument();
    expect(within(row).getByText("ZIP 97205")).toBeInTheDocument();
    expect(within(row).getByText("Today")).toBeInTheDocument();
    expect(row).not.toHaveTextContent(/null|undefined|Invalid|NaN/);

    const completeRow = screen.getByRole("link", { name: "Okafor, Maya E." }).closest("tr")!;
    expect(within(completeRow).queryByText(/^Missing/)).not.toBeInTheDocument();
  });

  it("shows how many patients each status filter would list", async () => {
    mockApi(() => page([maya], 1, { Inquiry: 3, Onboarding: 2, Active: 1, Churned: 0 }));
    renderList("/patients?status=Active");

    await screen.findByRole("link", { name: "Okafor, Maya E." });

    const filter = screen.getByRole("radiogroup", { name: "Filter by status" });
    expect(within(filter).getByRole("radio", { name: "All 6" })).toBeInTheDocument();
    expect(within(filter).getByRole("radio", { name: "Inquiry 3" })).toBeInTheDocument();
    expect(within(filter).getByRole("radio", { name: "Active 1" })).toBeChecked();
    expect(within(filter).getByRole("radio", { name: "Churned 0" })).toBeInTheDocument();
  });

  it("filters by the status picked, and All removes the filter", async () => {
    const { requests } = mockApi(() =>
      page([maya], 1, { Inquiry: 3, Onboarding: 2, Active: 1, Churned: 0 }),
    );
    renderList("/patients?page=2");
    await screen.findByRole("link", { name: "Okafor, Maya E." });
    const filter = screen.getByRole("radiogroup", { name: "Filter by status" });

    await userEvent.click(within(filter).getByRole("radio", { name: "Inquiry 3" }));
    // A new filter starts again from the first page.
    await waitFor(() =>
      expect(requests().at(-1)).toContain("status=Inquiry&sort=lastName&order=asc&page=1"),
    );

    await userEvent.click(within(filter).getByRole("radio", { name: "All 6" }));
    await waitFor(() => expect(requests().at(-1)).not.toContain("status="));
  });

  it("falls back to the API's defaults for address-bar values it would reject", async () => {
    const { requests } = mockApi(() => page([maya]));
    renderList("/patients?status=Archived&sort=favouriteColour&order=sideways&page=0");

    await screen.findByRole("link", { name: "Okafor, Maya E." });

    expect(requests()[0]).toBe("/api/patients?sort=lastName&order=asc&page=1&pageSize=25");
  });

  it("goes to the last page when the address bar asks for one past the end", async () => {
    const { requests } = mockApi(() => page([maya], 30));
    renderList("/patients?page=9");

    expect(await screen.findByText("Showing 26 to 30 of 30 patients")).toBeInTheDocument();
    expect(requests().map((url) => /page=(\d+)/.exec(url)?.[1])).toEqual(["9", "2"]);
  });

  it("asks the API for the search, filter and sort in the address bar", async () => {
    const { requests } = mockApi(() => page([maya]));
    renderList("/patients?q=maya&status=Active&sort=dateOfBirth&order=desc&page=2");

    await screen.findByRole("link", { name: "Okafor, Maya E." });

    expect(requests()[0]).toBe(
      "/api/patients?search=maya&status=Active&sort=dateOfBirth&order=desc&page=2&pageSize=25",
    );
    expect(screen.getByRole("textbox", { name: "Search patients by name" })).toHaveValue("maya");
    expect(screen.getByRole("columnheader", { name: /Date of birth/ })).toHaveAttribute(
      "aria-sort",
      "descending",
    );
  });

  it("searches as the provider types", async () => {
    const { requests } = mockApi((url) =>
      url.searchParams.get("search") === "oka" ? page([maya]) : page([daniel, maya]),
    );
    renderList();
    await screen.findByRole("link", { name: "Nguyen, Daniel" });

    await userEvent.type(screen.getByRole("textbox", { name: "Search patients by name" }), "oka");

    await waitFor(() =>
      expect(screen.queryByRole("link", { name: "Nguyen, Daniel" })).not.toBeInTheDocument(),
    );
    expect(requests().at(-1)).toContain("search=oka");
  });

  it("sorts when a column heading is pressed", async () => {
    const { requests } = mockApi(() => page([daniel, maya]));
    renderList();
    await screen.findByRole("link", { name: "Nguyen, Daniel" });

    await userEvent.click(screen.getByRole("button", { name: /Status/ }));

    await waitFor(() => expect(requests().at(-1)).toContain("sort=status&order=asc"));
  });

  it("says when nothing matches and clears the search and filter in one step", async () => {
    const { requests } = mockApi((url) =>
      url.searchParams.has("search") ? page([]) : page([maya]),
    );
    renderList("/patients?q=zzz&status=Churned");

    expect(await screen.findByRole("heading", { name: "No patients match" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Clear search and filter" }));

    expect(await screen.findByRole("link", { name: "Okafor, Maya E." })).toBeInTheDocument();
    expect(requests().at(-1)).not.toMatch(/search=|status=/);
    expect(screen.getByRole("textbox", { name: "Search patients by name" })).toHaveValue("");
  });

  it("pages through a long list", async () => {
    const { requests } = mockApi(() => page([maya], 60));
    renderList();

    expect(await screen.findByText("Showing 1 to 25 of 60 patients")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Page 3" }));

    await waitFor(() => expect(requests().at(-1)).toContain("page=3"));
    expect(await screen.findByText("Showing 51 to 60 of 60 patients")).toBeInTheDocument();
  });

  it("opens a patient when anywhere on their row is clicked", async () => {
    mockApi(() => page([maya]));
    renderWithProviders(
      <Routes>
        <Route path="/patients" element={<PatientListPage />} />
        <Route path="/patients/:id" element={<h1>Patient page</h1>} />
      </Routes>,
      { route: "/patients" },
    );

    const link = await screen.findByRole("link", { name: "Okafor, Maya E." });
    await userEvent.click(link.closest("tr")!.querySelector("td:last-child")!);

    expect(await screen.findByRole("heading", { name: "Patient page" })).toBeInTheDocument();
  });

  it("invites the first patient when there are none at all", async () => {
    mockApi(() => page([]));
    renderList();

    expect(await screen.findByRole("heading", { name: "No patients yet" })).toBeInTheDocument();
  });

  it("explains a failure and lets the provider try again", async () => {
    let failing = true;
    mockApi(() =>
      failing
        ? {
            status: 500,
            body: {
              error: { code: "INTERNAL_ERROR", message: "Something went wrong. Please try again." },
            },
          }
        : page([maya]),
    );
    renderList();

    expect(await screen.findByRole("alert")).toHaveTextContent("Could not load patients");

    failing = false;
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));

    expect(await screen.findByRole("link", { name: "Okafor, Maya E." })).toBeInTheDocument();
  });
});
