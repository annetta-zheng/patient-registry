import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Route, Routes } from "react-router-dom";
import { notifications } from "@mantine/notifications";
import { focusManager } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";
import { decideStatusChange, PATIENT_STATUSES, type Patient } from "@patient-records/shared";
import { buildPatient, mockApi, renderWithProviders } from "../test/utils";
import { PatientDetailPage } from "./PatientDetailPage";

function renderPage(id: string) {
  renderWithProviders(
    <Routes>
      <Route path="/patients" element={<h1>All patients</h1>} />
      <Route path="/patients/:id" element={<PatientDetailPage />} />
    </Routes>,
    { route: `/patients/${id}` },
  );
}

function renderDetail(patient: Patient) {
  mockApi((url) =>
    url.pathname === `/api/patients/${patient.id}` ? { body: patient } : undefined,
  );
  renderPage(patient.id);
}

const inquiry = buildPatient({
  firstName: "Test",
  middleName: null,
  lastName: "Test",
  dateOfBirth: null,
  status: "Inquiry",
  address: { line1: null, line2: null, city: null, state: null, postalCode: "00000" },
});

describe("PatientDetailPage", () => {
  it("offers Delete for an inquiry", async () => {
    renderDetail(inquiry);

    expect(await screen.findByRole("button", { name: "Delete" })).toBeInTheDocument();
  });

  it("offers no Delete for an inquiry who was once Active, and says the record is kept", async () => {
    renderDetail({ ...inquiry, hasBeenActive: true });

    await screen.findByRole("heading", { name: "Test Test" });
    expect(screen.queryByRole("button", { name: "Delete" })).not.toBeInTheDocument();
    expect(screen.getByText(/has been Active, so the record is kept/)).toBeInTheDocument();
  });

  it.each(["Onboarding", "Active", "Churned"] as const)(
    "offers no Delete for a patient who is %s, and points to Churned",
    async (status) => {
      renderDetail(buildPatient({ status }));

      await screen.findByRole("heading", { name: "Maya Elise Okafor" });
      expect(screen.queryByRole("button", { name: "Delete" })).not.toBeInTheDocument();
      expect(screen.getByText(/Churned/, { selector: "p" })).toBeInTheDocument();
    },
  );

  it("lists what is missing and shows no age without a date of birth", async () => {
    renderDetail(inquiry);

    const alert = await screen.findByRole("alert");
    expect(
      within(alert).getByText("Details needed before this patient can be Active"),
    ).toBeVisible();
    expect(
      within(alert)
        .getAllByRole("listitem")
        .map((item) => item.textContent),
    ).toEqual(["Date of birth", "Street address", "City", "State"]);
    expect(screen.getByText("Not recorded")).toBeInTheDocument();
    expect(screen.queryByText("Age")).not.toBeInTheDocument();
    expect(document.body).not.toHaveTextContent(/null|undefined|Invalid date|NaN/);
  });

  it("keeps Active unavailable in the quick status change and says why", async () => {
    renderDetail({ ...inquiry, status: "Onboarding" });

    const statusSelect = await screen.findByRole("combobox", { name: "Change status" });
    expect(statusSelect).toHaveAccessibleDescription(
      "Active needs a date of birth, street address, city and state first.",
    );

    await userEvent.click(statusSelect);
    expect(await screen.findByRole("option", { name: "Active" })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
    expect(screen.getByRole("option", { name: "Churned" })).not.toHaveAttribute(
      "aria-disabled",
      "true",
    );
  });

  it.each(PATIENT_STATUSES)(
    "offers a patient who is %s only the statuses they can change to",
    async (status) => {
      renderDetail(buildPatient({ status }));

      await userEvent.click(await screen.findByRole("combobox", { name: "Change status" }));

      const offered = (await screen.findAllByRole("option")).map((option) => option.textContent);
      // The current status is listed too, because it is what the picker shows as selected.
      expect(offered).toEqual(
        PATIENT_STATUSES.filter((next) => decideStatusChange(status, next).allowed),
      );
    },
  );

  it("changes the status from the patient page and says so", async () => {
    let current = buildPatient({ status: "Onboarding" });
    mockApi((url, method) => {
      if (url.pathname !== `/api/patients/${current.id}`) return undefined;
      if (method === "PATCH") current = { ...current, status: "Churned" };
      return { body: current };
    });
    const showNotification = vi.spyOn(notifications, "show");
    renderPage(current.id);

    await userEvent.click(await screen.findByRole("combobox", { name: "Change status" }));
    await userEvent.click(await screen.findByRole("option", { name: "Churned" }));

    await waitFor(() =>
      expect(showNotification).toHaveBeenCalledWith(
        expect.objectContaining({ message: "Maya Elise Okafor is now Churned." }),
      ),
    );
    expect(screen.getByRole("combobox", { name: "Change status" })).toHaveValue("Churned");
  });

  it("keeps the new status when an older request for the patient answers after the change", async () => {
    const before = buildPatient({ status: "Inquiry", version: 1 });
    const after = { ...before, status: "Onboarding" as const, version: 2 };
    const { fetchMock } = mockApi((url, method) => {
      if (url.pathname !== `/api/patients/${before.id}`) return undefined;
      return { body: method === "PATCH" ? after : before };
    });
    renderPage(before.id);
    const picker = await screen.findByRole("combobox", { name: "Change status" });

    // Coming back to the tab asks for the patient again. This request is slow, and it left
    // before the status change, so its answer is the patient as they were.
    let answerOldRequest!: () => void;
    const oldRequest = new Promise<void>((resolve) => (answerOldRequest = resolve));
    const respond = fetchMock.getMockImplementation()!;
    fetchMock.mockImplementation(async (input, init) => {
      if ((init?.method ?? "GET") === "GET") await oldRequest;
      return respond(input, init);
    });
    focusManager.setFocused(false);
    focusManager.setFocused(true);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));

    await userEvent.click(picker);
    await userEvent.click(await screen.findByRole("option", { name: "Onboarding" }));
    await waitFor(() => expect(picker).toHaveValue("Onboarding"));

    answerOldRequest();
    await waitFor(() => expect(fetchMock.mock.results.at(1)?.type).toBe("return"));
    await fetchMock.mock.results.at(1)?.value;
    // Give the cache a moment to take the late answer, had it been going to.
    await new Promise((resolve) => setTimeout(resolve, 50));

    expect(picker).toHaveValue("Onboarding");
    focusManager.setFocused(undefined);
  });

  it("sends only the new status, and names the fields when the server refuses it", async () => {
    // The record was complete when the page loaded, but someone has since cleared the date of birth.
    const patient = buildPatient({ status: "Onboarding" });
    const { fetchMock } = mockApi((url, method) => {
      if (url.pathname !== `/api/patients/${patient.id}`) return undefined;
      if (method === "GET") return { body: patient };
      if (method !== "PATCH") return undefined;
      return {
        status: 400,
        body: {
          error: {
            code: "VALIDATION_ERROR",
            message: "Some fields are invalid.",
            fields: { dateOfBirth: "Date of birth is required for Active status." },
          },
        },
      };
    });
    const showNotification = vi.spyOn(notifications, "show");
    renderPage(patient.id);

    await userEvent.click(await screen.findByRole("combobox", { name: "Change status" }));
    await userEvent.click(await screen.findByRole("option", { name: "Active" }));

    await waitFor(() =>
      expect(showNotification).toHaveBeenCalledWith(
        expect.objectContaining({
          title: "The status was not changed",
          message: "Date of birth is required for Active status.",
        }),
      ),
    );
    // Only the status is sent, so the change cannot overwrite anything else on the record.
    const patchBody = fetchMock.mock.calls.find(([, init]) => init?.method === "PATCH")?.[1]?.body;
    expect(patchBody).toBe(JSON.stringify({ status: "Active" }));
  });

  it("asks before deleting, starting on Keep patient, and returns to the list", async () => {
    const { fetchMock } = mockApi((url, method) => {
      if (url.pathname !== `/api/patients/${inquiry.id}`) return undefined;
      return method === "DELETE" ? { status: 204, body: undefined } : { body: inquiry };
    });
    const showNotification = vi.spyOn(notifications, "show");
    renderPage(inquiry.id);

    await userEvent.click(await screen.findByRole("button", { name: "Delete" }));
    const dialog = await screen.findByRole("dialog", { name: "Delete Test Test?" });
    // Focus starts on the safe choice, so Enter pressed by reflex does not delete.
    await waitFor(() =>
      expect(within(dialog).getByRole("button", { name: "Keep patient" })).toHaveFocus(),
    );
    await userEvent.click(within(dialog).getByRole("button", { name: "Delete patient" }));

    expect(await screen.findByRole("heading", { name: "All patients" })).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith(
      `/api/patients/${inquiry.id}`,
      expect.objectContaining({ method: "DELETE" }),
    );
    expect(showNotification).toHaveBeenCalledWith(
      expect.objectContaining({ message: "Test Test was deleted." }),
    );
  });

  it("deletes nothing when the provider chooses Keep patient", async () => {
    const { fetchMock } = mockApi((url, method) =>
      url.pathname === `/api/patients/${inquiry.id}` && method === "GET"
        ? { body: inquiry }
        : undefined,
    );
    renderPage(inquiry.id);

    await userEvent.click(await screen.findByRole("button", { name: "Delete" }));
    await userEvent.click(await screen.findByRole("button", { name: "Keep patient" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(fetchMock.mock.calls.every(([, init]) => init?.method !== "DELETE")).toBe(true);
  });

  it("stays on the patient and says why when the server keeps the record", async () => {
    mockApi((url, method) => {
      if (url.pathname !== `/api/patients/${inquiry.id}`) return undefined;
      if (method !== "DELETE") return { body: inquiry };
      return {
        status: 409,
        body: { error: { code: "CONFLICT", message: "This family has started onboarding." } },
      };
    });
    const showNotification = vi.spyOn(notifications, "show");
    renderPage(inquiry.id);

    await userEvent.click(await screen.findByRole("button", { name: "Delete" }));
    await userEvent.click(await screen.findByRole("button", { name: "Delete patient" }));

    await waitFor(() =>
      expect(showNotification).toHaveBeenCalledWith(
        expect.objectContaining({
          title: "The patient was not deleted",
          message: "This family has started onboarding.",
        }),
      ),
    );
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(screen.getByRole("heading", { name: "Test Test" })).toBeInTheDocument();
  });

  it("says when the patient does not exist", async () => {
    mockApi(() => ({
      status: 404,
      body: { error: { code: "NOT_FOUND", message: "Patient not found." } },
    }));
    renderPage(inquiry.id);

    expect(await screen.findByRole("heading", { name: "Patient not found" })).toBeInTheDocument();
  });

  it("explains a failed load and lets the provider try again", async () => {
    let failing = true;
    mockApi(() =>
      failing
        ? { status: 500, body: { error: { code: "INTERNAL_ERROR", message: "Server error." } } }
        : { body: inquiry },
    );
    renderPage(inquiry.id);

    expect(await screen.findByRole("alert")).toHaveTextContent("Could not load this patient");

    failing = false;
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));

    expect(await screen.findByRole("heading", { name: "Test Test" })).toBeInTheDocument();
  });

  it("shows a complete patient with no missing-details callout", async () => {
    renderDetail(buildPatient());

    expect(await screen.findByText("38 years old", { exact: false })).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});
