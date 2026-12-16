import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { COMPLETABLE_FIELDS } from "@patient-records/shared";
import { ApiError } from "../api/http";
import { buildPatient, mockApi, renderWithProviders } from "../test/utils";
import { PatientForm } from "./PatientForm";

const portland = { postalCode: "97205", city: "Portland", state: "OR" };
const longBeach = { postalCode: "90802", city: "Long Beach", state: "CA" };

function mockZipLookups() {
  mockApi((url) => {
    const match = [portland, longBeach].find(
      (place) => url.pathname === `/api/zip-codes/${place.postalCode}`,
    );
    return match ? { body: match } : undefined;
  });
}

function renderForm(props: Partial<React.ComponentProps<typeof PatientForm>> = {}) {
  const onSubmit = vi.fn().mockResolvedValue(undefined);
  renderWithProviders(
    <PatientForm submitLabel="Add patient" onSubmit={onSubmit} onCancel={() => {}} {...props} />,
  );
  return { onSubmit, user: userEvent.setup({ delay: null }) };
}

/**
 * Puts a whole value in a field at once, as pasting does. Typing it key by key
 * re-renders the form per character and is kept for the tests about typing.
 */
async function enter(user: ReturnType<typeof userEvent.setup>, input: HTMLElement, text: string) {
  await user.click(input);
  await user.paste(text);
}

const field = (name: string | RegExp) => screen.getByRole("textbox", { name });
const select = (name: string | RegExp) => screen.getByRole("combobox", { name });

describe("PatientForm", () => {
  it("shows the fields a status can require in the same order as the missing-details lists", () => {
    renderForm();

    const required = new Set<string>(COMPLETABLE_FIELDS.map((field) => field.path));
    // Each input carries its form path, so this reads the fields in the order they appear.
    const formOrder = Array.from(
      document.querySelectorAll<HTMLElement>("[data-path]"),
      (input) => input.dataset.path,
    ).filter((path) => path !== undefined && required.has(path));

    expect(formOrder).toEqual(COMPLETABLE_FIELDS.map((field) => field.path));
  });

  it("needs only first and last name, and moves focus to the first one missing", async () => {
    const { onSubmit, user } = renderForm();

    await user.click(screen.getByRole("button", { name: "Add patient" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("2 fields need your attention.");
    expect(field(/First name/)).toHaveAccessibleDescription("First name is required.");
    expect(field(/First name/)).toBeInvalid();
    expect(field(/Last name/)).toBeInvalid();
    expect(field(/Date of birth/)).toBeValid();
    expect(field(/ZIP code/)).toBeValid();
    expect(field(/First name/)).toHaveFocus();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("saves an inquiry with only a name and ZIP code", async () => {
    mockApi(() => ({
      status: 404,
      body: { error: { code: "NOT_FOUND", message: "No city found." } },
    }));
    const { onSubmit, user } = renderForm();

    await enter(user, field(/First name/), "jordan");
    await enter(user, field(/Last name/), "reyes");
    await enter(user, field(/ZIP code/), "00000");
    const save = screen.getByRole("button", { name: "Add patient" });
    await waitFor(() => expect(save).toBeEnabled());
    await user.click(save);

    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onSubmit).toHaveBeenCalledWith({
      firstName: "Jordan",
      middleName: null,
      lastName: "Reyes",
      dateOfBirth: null,
      status: "Inquiry",
      address: { line1: null, line2: null, city: null, state: null, postalCode: "00000" },
    });
  });

  it("says up front what an Active patient needs, from the shared rule", () => {
    renderForm();

    expect(
      screen.getByText(
        /an Active patient needs a date of birth, street address, ZIP code, city and state\./,
      ),
    ).toBeInTheDocument();
  });

  it.each([
    ["every status for a new patient", undefined, ["Inquiry", "Onboarding", "Active", "Churned"]],
    ["only allowed changes for a saved one", "Inquiry", ["Inquiry", "Onboarding"]],
  ] as const)("offers %s", async (_case, status, expected) => {
    const { user } = renderForm({ patient: status && buildPatient({ status }) });

    await user.click(select(/Status/));

    const offered = (await screen.findAllByRole("option")).map((option) => option.textContent);
    expect(offered).toEqual(expected);
  });

  it("explains why Active is unavailable until the record is complete", async () => {
    const incomplete = buildPatient({
      status: "Onboarding",
      dateOfBirth: null,
      address: { line1: null, line2: null, city: "Portland", state: "OR", postalCode: "97205" },
    });
    const { user } = renderForm({ patient: incomplete, submitLabel: "Save changes" });

    expect(select(/Status/)).toHaveAccessibleDescription(
      expect.stringContaining("Active needs a date of birth and street address first."),
    );
    await user.click(select(/Status/));
    expect(await screen.findByRole("option", { name: "Active" })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
    await user.keyboard("{Escape}");

    await enter(user, field(/Date of birth/), "4/17/2016");
    await enter(user, field(/Street address/), "412 Alder St");

    await user.click(select(/Status/));
    expect(await screen.findByRole("option", { name: "Active" })).not.toHaveAttribute(
      "aria-disabled",
      "true",
    );
    expect(select(/Status/)).not.toHaveAccessibleDescription(expect.stringContaining("needs"));
  });

  it("capitalizes names typed in one case and keeps mixed case as typed", async () => {
    const { user } = renderForm();

    await user.type(field(/First name/), "maya");
    await user.type(field(/Middle name/), "ELISE");
    await user.type(field(/Last name/), "McDonald");
    await user.tab();

    expect(field(/First name/)).toHaveValue("Maya");
    expect(field(/Middle name/)).toHaveValue("Elise");
    expect(field(/Last name/)).toHaveValue("McDonald");
  });

  it.each(["04/17/1988", "4-17-1988", "04171988"])(
    "accepts a date of birth typed as %s",
    async (typed) => {
      const { user } = renderForm();

      await user.type(field(/Date of birth/), typed);
      await user.tab();

      expect(field(/Date of birth/)).toHaveValue("04/17/1988");
    },
  );

  it("says why a date of birth in the future is not accepted, as soon as it is typed", async () => {
    const { user } = renderForm();

    await user.type(field(/Date of birth/), "01/01/2999");

    await waitFor(() =>
      expect(field(/Date of birth/)).toHaveAccessibleDescription(
        expect.stringContaining("Date of birth cannot be in the future."),
      ),
    );
  });

  it("keeps an impossible birthday visible on blur and requires a correction before saving", async () => {
    const { user, onSubmit } = renderForm();
    await enter(user, field(/First name/), "Olivia");
    await enter(user, field(/Last name/), "Bennett");
    const dob = field(/Date of birth/);
    await enter(user, dob, "02/30/2018");
    await user.tab();

    expect(dob).toHaveValue("02/30/2018");
    expect(dob).toHaveAccessibleDescription(
      expect.stringContaining("Enter a valid date of birth."),
    );
    await user.click(screen.getByRole("button", { name: "Add patient" }));
    expect(onSubmit).not.toHaveBeenCalled();
    expect(dob).toHaveFocus();

    await user.clear(dob);
    await user.paste("02/28/2018");
    await user.click(screen.getByRole("button", { name: "Add patient" }));
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ dateOfBirth: "2018-02-28" }));
  });

  it("cannot submit an old birthday by pressing Enter on an unfinished edit", async () => {
    const { user, onSubmit } = renderForm({ patient: buildPatient() });
    const dob = field(/Date of birth/);
    await user.click(dob);
    await user.keyboard("{End}{Backspace}{Enter}");

    expect(dob).toHaveValue("04/17/198");
    expect(dob).toBeInvalid();
    expect(onSubmit).not.toHaveBeenCalled();
    await user.tab();
    expect(dob).toHaveValue("04/17/198");
  });

  it("allows a provider to explicitly clear an invalid birthday on an inquiry", async () => {
    const { user, onSubmit } = renderForm({ patient: buildPatient({ status: "Inquiry" }) });
    const dob = field(/Date of birth/);
    await user.click(dob);
    await user.keyboard("{End}{Backspace}{Tab}");
    expect(dob).toBeInvalid();
    await user.clear(dob);
    await user.click(screen.getByRole("button", { name: "Add patient" }));
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ dateOfBirth: null }));
  });

  it("fills city and state from the ZIP code and submits a clean record", async () => {
    mockZipLookups();
    const { onSubmit, user } = renderForm();

    await enter(user, field(/First name/), "maya");
    await enter(user, field(/Last name/), "okafor");
    await enter(user, field(/Date of birth/), "4/17/1988");
    await enter(user, field(/Street address/), " 412 Alder St ");
    await enter(user, field(/ZIP code/), "97205");

    await waitFor(() => expect(field(/City/)).toHaveValue("Portland"));
    await waitFor(() => expect(select(/State/)).toHaveValue("Oregon"));
    expect(screen.getByText(/City and state filled in from ZIP code 97205/)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Add patient" }));

    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onSubmit).toHaveBeenCalledWith({
      firstName: "Maya",
      middleName: null,
      lastName: "Okafor",
      dateOfBirth: "1988-04-17",
      status: "Inquiry",
      address: {
        line1: "412 Alder St",
        line2: null,
        city: "Portland",
        state: "OR",
        postalCode: "97205",
      },
    });
  });

  it("looks up a ZIP+4 as typed", async () => {
    mockApi((url) =>
      url.pathname === "/api/zip-codes/97205-1234" ? { body: portland } : undefined,
    );
    const { user } = renderForm();

    await enter(user, field(/ZIP code/), "97205-1234");

    await waitFor(() => expect(field(/City/)).toHaveValue("Portland"));
  });

  it("never saves the previous ZIP's city while the next lookup is pending", async () => {
    const { fetchMock } = mockApi(() => ({ body: portland }));
    const { user, onSubmit } = renderForm();
    await enter(user, field(/First name/), "Olivia");
    await enter(user, field(/Last name/), "Bennett");
    const zip = field(/ZIP code/);
    const save = screen.getByRole("button", { name: "Add patient" });
    await enter(user, zip, "97205");
    await waitFor(() => expect(field(/City/)).toHaveValue("Portland"));

    let finish!: (response: Response) => void;
    fetchMock.mockImplementationOnce(
      () =>
        new Promise<Response>((resolve) => {
          finish = resolve;
        }),
    );
    await user.clear(zip);
    await user.paste("92801");
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(field(/City/)).toHaveValue("");
    expect(select(/State/)).toHaveValue("");
    expect(save).toBeDisabled();
    await user.keyboard("{Enter}");
    expect(onSubmit).not.toHaveBeenCalled();

    finish(Response.json({ postalCode: "92801", city: "Anaheim", state: "CA" }));
    await waitFor(() => expect(field(/City/)).toHaveValue("Anaheim"));
    await user.click(save);
    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({
        address: expect.objectContaining({ postalCode: "92801", city: "Anaheim", state: "CA" }),
      }),
    );
  });

  it("drops stale autofill for an unknown ZIP but keeps the city typed by hand", async () => {
    mockApi((url) =>
      url.pathname.endsWith("97205")
        ? { body: portland }
        : { status: 404, body: { error: { code: "ZIP_CODE_NOT_FOUND", message: "Not found." } } },
    );
    const { user } = renderForm();
    const zip = field(/ZIP code/);
    await enter(user, zip, "97205");
    await waitFor(() => expect(select(/State/)).toHaveValue("Oregon"));
    await user.clear(field(/City/));
    await user.paste("Lakewood");
    await user.clear(zip);
    await user.paste("00000");
    await screen.findByText(/We do not recognize this ZIP code/);
    expect(field(/City/)).toHaveValue("Lakewood");
    expect(select(/State/)).toHaveValue("");
    expect(screen.getByRole("button", { name: "Add patient" })).toBeEnabled();
  });

  it("calls a ZIP code unknown only when the API says so, not for any other 404", async () => {
    let code = "ZIP_CODE_NOT_FOUND";
    const { fetchMock } = mockApi(() => ({
      status: 404,
      body: { error: { code, message: "Not found." } },
    }));
    const { user } = renderForm();

    await enter(user, field(/ZIP code/), "00000");
    expect(await screen.findByText(/We do not recognize this ZIP code/)).toBeInTheDocument();

    code = "NOT_FOUND";
    await user.clear(field(/ZIP code/));
    await enter(user, field(/ZIP code/), "97205");
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(await screen.findByText(/ZIP lookup is unavailable/)).toBeInTheDocument();
    expect(screen.queryByText(/We do not recognize/)).not.toBeInTheDocument();
  });

  it("offers the ZIP code's city instead of overwriting one the provider typed", async () => {
    mockZipLookups();
    const { user } = renderForm();

    await enter(user, field(/City/), "Beaverton");
    await enter(user, field(/ZIP code/), "97205");

    const useSuggestion = await screen.findByRole("button", { name: /Use Portland, OR/ });
    expect(field(/City/)).toHaveValue("Beaverton");
    await waitFor(() => expect(select(/State/)).toHaveValue("Oregon"));

    await user.click(useSuggestion);

    expect(field(/City/)).toHaveValue("Portland");
    await waitFor(() => expect(select(/State/)).toHaveValue("Oregon"));
  });

  it("fills only the city when a state was chosen by hand, even across ZIP changes", async () => {
    mockZipLookups();
    const { user } = renderForm();
    const zip = field(/ZIP code/);
    await user.click(select(/State/));
    await user.click(await screen.findByRole("option", { name: "California" }));
    await enter(user, zip, "90802");
    await waitFor(() => expect(field(/City/)).toHaveValue("Long Beach"));
    await user.clear(zip);
    await user.paste("97205");
    await waitFor(() => expect(field(/City/)).toHaveValue("Portland"));
    expect(select(/State/)).toHaveValue("California");
    expect(screen.getByRole("button", { name: /Use Portland, OR/ })).toBeVisible();
  });

  it("refills cleared fields when an edit returns to the saved ZIP", async () => {
    mockZipLookups();
    const { user } = renderForm({ patient: buildPatient() });
    const zip = field(/ZIP code/);
    await user.clear(zip);
    await user.paste("90802");
    await user.click(await screen.findByRole("button", { name: /Use Long Beach, CA/ }));
    expect(field(/City/)).toHaveValue("Long Beach");
    await waitFor(() => expect(select(/State/)).toHaveValue("California"));
    await user.clear(zip);
    await user.paste("97205");
    await waitFor(() => expect(field(/City/)).toHaveValue("Portland"));
    await waitFor(() => expect(select(/State/)).toHaveValue("Oregon"));
  });

  it("starts with the patient's values when editing and does not look up their ZIP code", () => {
    const { fetchMock } = mockApi(() => undefined);
    renderForm({ patient: buildPatient(), submitLabel: "Save changes" });

    expect(field(/First name/)).toHaveValue("Maya");
    expect(field(/Middle name/)).toHaveValue("Elise");
    expect(field(/Date of birth/)).toHaveValue("04/17/1988");
    expect(select(/Status/)).toHaveValue("Active");
    expect(select(/State/)).toHaveValue("Oregon");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("shows errors from the server on the fields they belong to", async () => {
    const onSubmit = vi.fn().mockRejectedValue(
      new ApiError("Some fields are invalid.", 400, "VALIDATION_ERROR", {
        "address.postalCode": "Enter a 5-digit ZIP code or ZIP+4.",
      }),
    );
    const { user } = renderForm({ patient: buildPatient(), submitLabel: "Save changes", onSubmit });

    await user.click(screen.getByRole("button", { name: "Save changes" }));

    await waitFor(() =>
      expect(field(/ZIP code/)).toHaveAccessibleDescription("Enter a 5-digit ZIP code or ZIP+4."),
    );
    expect(field(/ZIP code/)).toHaveFocus();
  });

  it("explains when the patient could not be saved for another reason", async () => {
    const onSubmit = vi.fn().mockRejectedValue(new ApiError("Could not reach the server.", 0));
    const { user } = renderForm({ patient: buildPatient(), submitLabel: "Save changes", onSubmit });

    await user.click(screen.getByRole("button", { name: "Save changes" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Could not reach the server.");
  });
});
