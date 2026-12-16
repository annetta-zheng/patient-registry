import { notifications } from "@mantine/notifications";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type {
  Patient,
  PatientInput,
  PatientListResponse,
  PatientUpdate,
} from "@patient-records/shared";
import { App } from "./App";
import { buildPatient, mockApi, renderWithProviders } from "./test/utils";

const maya = buildPatient();
const MAYA_PATH = `/api/patients/${maya.id}`;
const DUPLICATE_CHECK = "/api/patients/duplicate-check";

const emptyList: PatientListResponse = {
  data: [],
  page: 1,
  pageSize: 25,
  total: 0,
  statusCounts: { Inquiry: 0, Onboarding: 0, Active: 0, Churned: 0 },
};

function renderApp(route: string) {
  renderWithProviders(<App />, { route });
  return userEvent.setup({ delay: null });
}

const field = (name: RegExp) => screen.getByRole("textbox", { name });

/** How many POST requests went to exactly this path. */
function postsTo(fetchMock: ReturnType<typeof mockApi>["fetchMock"], path: string) {
  return fetchMock.mock.calls.filter(
    ([input, init]) => init?.method === "POST" && String(input) === path,
  ).length;
}

/** The JSON body of the last request sent with `method`. */
function sentBody(fetchMock: ReturnType<typeof mockApi>["fetchMock"], method: string) {
  const call = fetchMock.mock.calls.filter(([, init]) => init?.method === method).at(-1);
  return call ? (JSON.parse(String(call[1]?.body)) as PatientUpdate) : undefined;
}

describe("App routes", () => {
  it("opens the patient list at the root address", async () => {
    mockApi((url) => (url.pathname === "/api/patients" ? { body: emptyList } : undefined));
    renderApp("/");

    expect(await screen.findByRole("heading", { name: "Patients", level: 1 })).toBeInTheDocument();
  });

  it("says when an address leads nowhere, and links back to the list", async () => {
    mockApi((url) => (url.pathname === "/api/patients" ? { body: emptyList } : undefined));
    const user = renderApp("/billing");

    expect(screen.getByRole("heading", { name: "Page not found" })).toBeInTheDocument();
    await user.click(screen.getByRole("link", { name: "Go to all patients" }));

    expect(await screen.findByRole("heading", { name: "Patients", level: 1 })).toBeInTheDocument();
    // A screen reader starts reading the new page, as it would after a full page load.
    expect(screen.getByRole("main")).toHaveFocus();
  });
});

describe("Going back to the list", () => {
  const FILTERED = "?q=oka&status=Active&sort=createdAt&order=desc";
  const filteredList: PatientListResponse = {
    ...emptyList,
    data: [maya],
    total: 1,
    statusCounts: { ...emptyList.statusCounts, Active: 1 },
  };

  function mockListAndMaya() {
    return mockApi((url) => {
      if (url.pathname === "/api/patients") return { body: filteredList };
      if (url.pathname === MAYA_PATH) return { body: maya };
      if (url.pathname === DUPLICATE_CHECK) return { body: { matches: [] } };
      return undefined;
    });
  }

  it("returns from a patient to the same search, filter and sort", async () => {
    mockListAndMaya();
    const user = renderApp(`/patients${FILTERED}`);

    await user.click(await screen.findByRole("link", { name: "Okafor, Maya E." }));
    const back = await screen.findByRole("link", { name: "All patients" });

    expect(back).toHaveAttribute("href", `/patients${FILTERED}`);
    await user.click(back);
    expect(await screen.findByRole("textbox", { name: "Search patients by name" })).toHaveValue(
      "oka",
    );
  });

  it("still remembers the list after the patient is edited and saved", async () => {
    mockListAndMaya();
    const user = renderApp(`/patients${FILTERED}`);

    await user.click(await screen.findByRole("link", { name: "Okafor, Maya E." }));
    await user.click(await screen.findByRole("link", { name: "Edit" }));
    await user.click(await screen.findByRole("button", { name: "Save changes" }));

    expect(await screen.findByRole("link", { name: "All patients" })).toHaveAttribute(
      "href",
      `/patients${FILTERED}`,
    );
  });

  it("opens the plain list from a patient reached by its own address", async () => {
    mockListAndMaya();
    renderApp(`/patients/${maya.id}`);

    expect(await screen.findByRole("link", { name: "All patients" })).toHaveAttribute(
      "href",
      "/patients",
    );
  });
});

describe("Leaving a form with unsaved changes", () => {
  function mockEmptyList() {
    return mockApi((url) => (url.pathname === "/api/patients" ? { body: emptyList } : undefined));
  }

  async function typeFirstName(user: ReturnType<typeof userEvent.setup>) {
    await user.click(field(/First name/));
    await user.paste("Jordan");
  }

  it("asks first, and Keep editing stays on the form as typed", async () => {
    mockEmptyList();
    const user = renderApp("/patients/new");
    await typeFirstName(user);

    await user.click(screen.getByRole("button", { name: "Cancel" }));
    const dialog = await screen.findByRole("dialog", { name: "Leave without saving?" });
    await user.click(within(dialog).getByRole("button", { name: "Keep editing" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(field(/First name/)).toHaveValue("Jordan");
  });

  it("leaves on Discard changes", async () => {
    mockEmptyList();
    const user = renderApp("/patients/new");
    await typeFirstName(user);

    await user.click(screen.getByRole("link", { name: "All patients" }));
    const dialog = await screen.findByRole("dialog", { name: "Leave without saving?" });
    await user.click(within(dialog).getByRole("button", { name: "Discard changes" }));

    expect(await screen.findByRole("heading", { name: "Patients", level: 1 })).toBeInTheDocument();
  });

  it("asks the browser to warn before the tab is closed, only once something is typed", async () => {
    mockEmptyList();
    const user = renderApp("/patients/new");
    const closeTab = () => {
      const event = new Event("beforeunload", { cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    };

    expect(closeTab()).toBe(false);
    await typeFirstName(user);
    expect(closeTab()).toBe(true);
  });
});

describe("Add patient page", () => {
  it("adds a patient from a name alone and opens their page", async () => {
    const jordan = buildPatient({
      id: "5e2b8c41-7d3a-4f19-a6c2-91b0e4d7f358",
      firstName: "Jordan",
      middleName: null,
      lastName: "Reyes",
      dateOfBirth: null,
      status: "Inquiry",
      address: { line1: null, line2: null, city: null, state: null, postalCode: null },
    });
    const { fetchMock } = mockApi((url, method) => {
      if (url.pathname === "/api/patients" && method === "POST")
        return { status: 201, body: jordan };
      if (url.pathname === `/api/patients/${jordan.id}`) return { body: jordan };
      return undefined;
    });
    const showNotification = vi.spyOn(notifications, "show");
    const user = renderApp("/patients/new");

    await user.click(field(/First name/));
    await user.paste("jordan");
    await user.click(field(/Last name/));
    await user.paste("reyes");
    await user.click(screen.getByRole("button", { name: "Add patient" }));

    expect(await screen.findByRole("heading", { name: "Jordan Reyes" })).toBeInTheDocument();
    expect(sentBody(fetchMock, "POST")).toMatchObject({
      firstName: "Jordan",
      lastName: "Reyes",
      status: "Inquiry",
    });
    expect(showNotification).toHaveBeenCalledWith(
      expect.objectContaining({ message: "Jordan Reyes was added." }),
    );
  });

  it("adds the patient once when Add patient is pressed again while the save is running", async () => {
    const jordan = buildPatient({ firstName: "Jordan", middleName: null, lastName: "Reyes" });
    const { fetchMock } = mockApi((url, method) => {
      if (url.pathname === "/api/patients" && method === "POST")
        return { status: 201, body: jordan };
      if (url.pathname === `/api/patients/${jordan.id}`) return { body: jordan };
      return undefined;
    });
    // A slow server: the save does not answer until the test lets it.
    let answer!: () => void;
    const slowServer = new Promise<void>((resolve) => (answer = resolve));
    const respond = fetchMock.getMockImplementation()!;
    fetchMock.mockImplementation(async (input, init) => {
      if (init?.method === "POST") await slowServer;
      return respond(input, init);
    });
    const user = renderApp("/patients/new");

    await user.click(field(/First name/));
    await user.paste("Jordan");
    await user.click(field(/Last name/));
    await user.paste("Reyes");
    const addPatient = screen.getByRole("button", { name: "Add patient" });
    await user.click(addPatient);
    await waitFor(() => expect(addPatient).toBeDisabled());
    await user.click(addPatient);
    await user.keyboard("{Enter}");
    answer();

    expect(await screen.findByRole("heading", { name: "Jordan Reyes" })).toBeInTheDocument();
    expect(postsTo(fetchMock, "/api/patients")).toBe(1);
  });

  describe("while a save is running", () => {
    const jordan = buildPatient({ firstName: "Jordan", middleName: null, lastName: "Reyes" });

    /** A server that does not answer the save until `answer` is called. */
    function mockSlowSave() {
      const { fetchMock } = mockApi((url, method) => {
        if (url.pathname === "/api/patients" && method === "POST")
          return { status: 201, body: jordan };
        if (url.pathname === "/api/patients") return { body: emptyList };
        if (url.pathname === `/api/patients/${jordan.id}`) return { body: jordan };
        return undefined;
      });
      let answer!: () => void;
      const slowServer = new Promise<void>((resolve) => (answer = resolve));
      const respond = fetchMock.getMockImplementation()!;
      fetchMock.mockImplementation(async (input, init) => {
        if (init?.method === "POST") await slowServer;
        return respond(input, init);
      });
      return { fetchMock, answer };
    }

    async function startSaving(user: ReturnType<typeof userEvent.setup>) {
      await user.click(field(/First name/));
      await user.paste("Jordan");
      await user.click(field(/Last name/));
      await user.paste("Reyes");
      await user.click(screen.getByRole("button", { name: "Add patient" }));
      await waitFor(() => expect(field(/First name/)).toBeDisabled());
    }

    it("locks every field, so what is saved is what the form shows", async () => {
      const { fetchMock, answer } = mockSlowSave();
      const user = renderApp("/patients/new");
      await startSaving(user);

      for (const input of [...screen.getAllByRole("textbox"), ...screen.getAllByRole("combobox")]) {
        expect(input).toBeDisabled();
      }
      await user.type(field(/First name/), "x");
      expect(field(/First name/)).toHaveValue("Jordan");

      answer();
      expect(await screen.findByRole("heading", { name: "Jordan Reyes" })).toBeInTheDocument();
      expect(sentBody(fetchMock, "POST")).toMatchObject({ firstName: "Jordan" });
    });

    it("does not pull the provider back when they have gone to another page meanwhile", async () => {
      const { answer } = mockSlowSave();
      const showNotification = vi.spyOn(notifications, "show");
      const user = renderApp("/patients/new");
      await startSaving(user);

      await user.click(screen.getByRole("link", { name: "All patients" }));
      expect(
        await screen.findByRole("heading", { name: "Patients", level: 1 }),
      ).toBeInTheDocument();
      answer();

      await waitFor(() =>
        expect(showNotification).toHaveBeenCalledWith(
          expect.objectContaining({ message: "Jordan Reyes was added." }),
        ),
      );
      expect(screen.getByRole("heading", { name: "Patients", level: 1 })).toBeInTheDocument();
      expect(screen.queryByRole("heading", { name: "Jordan Reyes" })).not.toBeInTheDocument();
    });
  });

  describe("with the same name and date of birth as an existing patient", () => {
    const existing = buildPatient({ dateOfBirth: "2016-04-17" });
    const added = buildPatient({
      id: "5e2b8c41-7d3a-4f19-a6c2-91b0e4d7f358",
      dateOfBirth: "2016-04-17",
    });

    async function fillIn(user: ReturnType<typeof userEvent.setup>) {
      for (const [name, value] of [
        [/First name/, "maya"],
        [/Last name/, "okafor"],
        [/Date of birth/, "4/17/2016"],
      ] as const) {
        await user.click(field(name));
        await user.paste(value);
      }
      await user.click(screen.getByRole("button", { name: "Add patient" }));
    }

    function mockDuplicate() {
      return mockApi((url, method) => {
        if (url.pathname === "/api/patients/duplicate-check")
          return { body: { matches: [existing] } };
        if (url.pathname === "/api/patients" && method === "POST")
          return { status: 201, body: added };
        if (url.pathname === `/api/patients/${added.id}`) return { body: added };
        return undefined;
      });
    }

    it("warns first, links to the existing record, and adds only when asked", async () => {
      const { fetchMock } = mockDuplicate();
      const user = renderApp("/patients/new");

      await fillIn(user);

      const dialog = await screen.findByRole("dialog", {
        name: "This patient may already be here",
      });
      expect(within(dialog).getByRole("link", { name: "Maya Elise Okafor" })).toHaveAttribute(
        "href",
        `/patients/${existing.id}`,
      );
      expect(dialog).toHaveTextContent("Apr 17, 2016 · Active · Portland, OR");
      await waitFor(() =>
        expect(within(dialog).getByRole("button", { name: "Go back" })).toHaveFocus(),
      );
      expect(sentBody(fetchMock, "POST")).toMatchObject({ dateOfBirth: "2016-04-17" });
      expect(postsTo(fetchMock, "/api/patients")).toBe(0);

      await user.click(within(dialog).getByRole("button", { name: "Add anyway" }));

      expect(
        await screen.findByRole("heading", { name: "Maya Elise Okafor", level: 1 }),
      ).toBeInTheDocument();
      expect(postsTo(fetchMock, "/api/patients")).toBe(1);
    });

    it("keeps the form as typed and saves nothing on Go back", async () => {
      const { fetchMock } = mockDuplicate();
      const user = renderApp("/patients/new");

      await fillIn(user);
      await user.click(await screen.findByRole("button", { name: "Go back" }));

      await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
      expect(field(/First name/)).toHaveValue("Maya");
      expect(postsTo(fetchMock, "/api/patients")).toBe(0);
    });
  });

  it("goes back to the list on Cancel without saving", async () => {
    const { fetchMock } = mockApi((url) =>
      url.pathname === "/api/patients" ? { body: emptyList } : undefined,
    );
    const user = renderApp("/patients/new");

    await user.click(screen.getByRole("button", { name: "Cancel" }));

    expect(await screen.findByRole("heading", { name: "Patients", level: 1 })).toBeInTheDocument();
    expect(sentBody(fetchMock, "POST")).toBeUndefined();
  });
});

describe("Edit patient page", () => {
  it("saves the whole record with PUT and returns to the patient", async () => {
    let current: Patient = maya;
    const { fetchMock } = mockApi((url, method) => {
      if (url.pathname !== MAYA_PATH) return undefined;
      if (method === "PUT") {
        current = { ...maya, ...sentBody(fetchMock, "PUT")! };
      }
      return { body: current };
    });
    const showNotification = vi.spyOn(notifications, "show");
    const user = renderApp(`/patients/${maya.id}/edit`);

    expect(
      await screen.findByRole("heading", { name: "Edit Maya Elise Okafor" }),
    ).toBeInTheDocument();
    await user.clear(field(/Street address/));
    await user.paste("500 Pine St");
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    expect(await screen.findByRole("heading", { name: "Maya Elise Okafor" })).toBeInTheDocument();
    expect(screen.getByText("500 Pine St")).toBeInTheDocument();
    // PUT replaces the record, so every field goes with it, not only the changed one.
    expect(sentBody(fetchMock, "PUT")).toEqual({
      firstName: "Maya",
      middleName: "Elise",
      lastName: "Okafor",
      dateOfBirth: "1988-04-17",
      status: "Active",
      address: { ...maya.address, line1: "500 Pine St" },
      version: maya.version,
    });
    expect(showNotification).toHaveBeenCalledWith(
      expect.objectContaining({ message: "Changes to Maya Elise Okafor were saved." }),
    );
    // The name and date of birth did not change, so there is nothing new to check.
    expect(postsTo(fetchMock, "/api/patients/duplicate-check")).toBe(0);
  });

  it("checks for duplicates when the date of birth changes, leaving out this patient", async () => {
    const { fetchMock } = mockApi((url, method) => {
      if (url.pathname === "/api/patients/duplicate-check") return { body: { matches: [] } };
      if (url.pathname !== MAYA_PATH) return undefined;
      return { body: method === "PUT" ? { ...maya, dateOfBirth: "2016-04-17" } : maya };
    });
    const user = renderApp(`/patients/${maya.id}/edit`);

    await user.clear(await screen.findByRole("textbox", { name: /Date of birth/ }));
    await user.paste("4/17/2016");
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    expect(
      await screen.findByRole("heading", { name: "Maya Elise Okafor", level: 1 }),
    ).toBeInTheDocument();
    expect(sentBody(fetchMock, "POST")).toMatchObject({
      dateOfBirth: "2016-04-17",
      excludeId: maya.id,
    });
    expect(sentBody(fetchMock, "PUT")).toMatchObject({ dateOfBirth: "2016-04-17" });
  });

  describe("when someone else saves the same patient first", () => {
    /**
     * Opens the form on `opened`, then stores `changes` as another save would.
     * The API refuses a save of an old version. `duplicates` answers the duplicate check.
     */
    async function openThenTheySave(
      opened: Patient,
      changes: Partial<Patient>,
      duplicates: (check: PatientInput) => Patient[] = () => [],
    ) {
      let current = opened;
      const theySave = (change: Partial<Patient>) => {
        current = { ...current, ...change, version: current.version + 1 };
      };
      const { fetchMock } = mockApi((url, method) => {
        if (url.pathname === DUPLICATE_CHECK) {
          return { body: { matches: duplicates(sentBody(fetchMock, "POST")!) } };
        }
        if (url.pathname !== MAYA_PATH) return undefined;
        if (method === "PUT") {
          const { version, ...sent } = sentBody(fetchMock, "PUT")!;
          if (version !== current.version) {
            return {
              status: 409,
              body: { error: { code: "OUTDATED_VERSION", message: "This patient was changed." } },
            };
          }
          theySave(sent);
        }
        return { body: current };
      });
      const user = renderApp(`/patients/${maya.id}/edit`);
      await screen.findByRole("textbox", { name: /First name/ });
      theySave(changes);

      const retype = async (name: RegExp, text: string) => {
        await user.clear(field(name));
        await user.paste(text);
      };
      return {
        user,
        retype,
        theySave,
        duplicateChecks: () => postsTo(fetchMock, DUPLICATE_CHECK),
        stored: () => current,
        save: () => user.click(screen.getByRole("button", { name: "Save changes" })),
      };
    }

    const choose = (group: string, option: RegExp) =>
      within(screen.getByRole("radiogroup", { name: group })).getByRole("radio", { name: option });

    it("merges the two edits without asking when they do not conflict", async () => {
      const { user, save, stored } = await openThenTheySave(
        buildPatient({ status: "Onboarding" }),
        { status: "Active" },
      );
      await user.clear(field(/Street address/));
      await user.paste("500 Pine St");

      await save();

      expect(await screen.findByText("500 Pine St")).toBeInTheDocument();
      expect(stored()).toMatchObject({
        status: "Active",
        address: { ...maya.address, line1: "500 Pine St" },
      });
    });

    it("asks whose value to keep for each conflict, and keeps the rest of both", async () => {
      const { user, save, stored } = await openThenTheySave(maya, {
        middleName: "Theirs",
        status: "Churned",
      });
      await user.clear(field(/Middle name/));
      await user.paste("Mine");

      await save();

      const dialog = await screen.findByRole("dialog", {
        name: "This patient was changed while you were editing",
      });
      // Status was changed by them alone, so there is nothing to ask about it.
      expect(within(dialog).getAllByRole("radiogroup")).toHaveLength(1);
      expect(within(dialog).getByRole("button", { name: "Save" })).toBeDisabled();
      expect(choose("Middle name", /Already saved: Theirs/)).not.toBeChecked();

      await user.click(choose("Middle name", /Entered here: Mine/));
      await user.click(within(dialog).getByRole("button", { name: "Save" }));

      expect(
        await screen.findByRole("heading", { name: "Maya Mine Okafor", level: 1 }),
      ).toBeInTheDocument();
      expect(stored()).toMatchObject({ middleName: "Mine", status: "Churned" });
    });

    it("keeps the form as typed, and their version stored, on Go back", async () => {
      const { user, save, stored } = await openThenTheySave(maya, { middleName: "Theirs" });
      await user.clear(field(/Middle name/));
      await user.paste("Mine");
      await save();

      await user.click(await screen.findByRole("button", { name: "Go back" }));

      await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
      expect(field(/Middle name/)).toHaveValue("Mine");
      expect(stored().middleName).toBe("Theirs");
    });

    it("does not save choices that together break the Active rule", async () => {
      const { user, save, stored } = await openThenTheySave(
        buildPatient({ status: "Onboarding" }),
        { status: "Active" },
      );
      await user.click(screen.getByRole("button", { name: "Clear date of birth" }));
      await save();

      const dialog = await screen.findByRole("dialog");
      await user.click(choose("Date of birth", /Entered here: blank/));
      await user.click(choose("Status", /Already saved: Active/));
      expect(within(dialog).getByRole("alert")).toHaveTextContent("Active needs a date of birth.");
      expect(within(dialog).getByRole("button", { name: "Save" })).toBeDisabled();

      await user.click(choose("Date of birth", /Already saved: Apr 17, 1988/));
      await user.click(within(dialog).getByRole("button", { name: "Save" }));

      await waitFor(() => expect(stored().version).toBe(3));
      expect(stored()).toMatchObject({ dateOfBirth: "1988-04-17", status: "Active" });
    });

    it("does not put a ZIP-only address on a patient someone else made Active", async () => {
      const { user, save, stored } = await openThenTheySave(
        buildPatient({ status: "Onboarding" }),
        { status: "Active" },
      );
      // The family moved and the new street is not known yet: only the ZIP code stays.
      await user.clear(field(/Street address/));
      await user.clear(field(/Apartment/));
      await user.clear(field(/City/));
      await user.click(screen.getByRole("combobox", { name: /State/ }));
      await user.click(await screen.findByRole("option", { name: "Oregon" }));
      await save();

      const dialog = await screen.findByRole("dialog");
      await user.click(choose("Address", /Entered here: ZIP 97205/));
      await user.click(choose("Status", /Already saved: Active/));
      expect(within(dialog).getByRole("alert")).toHaveTextContent(
        "Active needs a street address, city and state.",
      );
      expect(within(dialog).getByRole("button", { name: "Save" })).toBeDisabled();

      // Keeping the short address is possible by taking the patient back to Onboarding.
      await user.click(choose("Status", /Entered here: Onboarding/));
      await user.click(within(dialog).getByRole("button", { name: "Save" }));

      await waitFor(() => expect(stored().version).toBe(3));
      expect(stored()).toMatchObject({
        status: "Onboarding",
        address: { line1: null, line2: null, city: null, state: null, postalCode: "97205" },
      });
    });

    it("does not save a status that can no longer follow the one saved meanwhile", async () => {
      const { user, save, stored } = await openThenTheySave(
        buildPatient({ status: "Onboarding" }),
        { status: "Churned" },
      );
      // Allowed when the form was opened: Onboarding can go back to Inquiry.
      await user.click(screen.getByRole("combobox", { name: /Status/ }));
      await user.click(await screen.findByRole("option", { name: "Inquiry" }));
      await save();

      const dialog = await screen.findByRole("dialog");
      await user.click(choose("Status", /Entered here: Inquiry/));
      expect(within(dialog).getByRole("alert")).toHaveTextContent(
        "A Churned patient can only move to Onboarding or Active.",
      );
      expect(within(dialog).getByRole("button", { name: "Save" })).toBeDisabled();

      await user.click(choose("Status", /Already saved: Churned/));
      await user.click(within(dialog).getByRole("button", { name: "Save" }));

      await waitFor(() => expect(stored().version).toBe(3));
      expect(stored().status).toBe("Churned");
    });

    it("merges again when the patient is saved yet again meanwhile", async () => {
      const { user, save, retype, theySave, stored } = await openThenTheySave(maya, {
        middleName: "Theirs",
      });
      await retype(/Middle name/, "Mine");
      await save();
      await user.click(await screen.findByRole("radio", { name: /Entered here: Mine/ }));
      theySave({ status: "Churned" });

      await user.click(screen.getByRole("button", { name: "Save" }));

      expect(
        await screen.findByRole("heading", { name: "Maya Mine Okafor", level: 1 }),
      ).toBeInTheDocument();
      // The second merge had no conflict, so the choice already made stands.
      expect(stored()).toMatchObject({ middleName: "Mine", status: "Churned", version: 4 });
    });

    it("checks for duplicates again when two renames add up to a new name", async () => {
      const other = buildPatient({ id: "other", firstName: "Mia", lastName: "Reyes" });
      const { user, save, retype, duplicateChecks, stored } = await openThenTheySave(
        maya,
        { lastName: "Reyes" },
        (check) => (check.firstName === "Mia" && check.lastName === "Reyes" ? [other] : []),
      );
      await retype(/First name/, "Mia");

      await save();
      await user.click(await screen.findByRole("button", { name: "Save anyway" }));

      await waitFor(() => expect(stored()).toMatchObject({ firstName: "Mia", lastName: "Reyes" }));
      expect(duplicateChecks()).toBe(2);
    });

    it("does not ask again about a name the provider already let through", async () => {
      const other = buildPatient({ id: "other", firstName: "Mia" });
      const { user, save, retype, duplicateChecks, stored } = await openThenTheySave(
        maya,
        { status: "Churned" },
        () => [other],
      );
      await retype(/First name/, "Mia");

      await save();
      await user.click(await screen.findByRole("button", { name: "Save anyway" }));

      await waitFor(() => expect(stored()).toMatchObject({ firstName: "Mia", status: "Churned" }));
      expect(duplicateChecks()).toBe(1);
    });
  });

  it("goes back to the patient on Cancel without saving", async () => {
    const { fetchMock } = mockApi((url) =>
      url.pathname === MAYA_PATH ? { body: maya } : undefined,
    );
    const user = renderApp(`/patients/${maya.id}/edit`);

    await user.click(await screen.findByRole("button", { name: "Cancel" }));

    expect(await screen.findByRole("heading", { name: "Maya Elise Okafor" })).toBeInTheDocument();
    expect(sentBody(fetchMock, "PUT")).toBeUndefined();
  });

  it("says when the patient does not exist", async () => {
    mockApi((url) =>
      url.pathname === MAYA_PATH
        ? { status: 404, body: { error: { code: "NOT_FOUND", message: "Patient not found." } } }
        : undefined,
    );
    renderApp(`/patients/${maya.id}/edit`);

    expect(await screen.findByRole("heading", { name: "Patient not found" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back to all patients" })).toHaveAttribute(
      "href",
      "/patients",
    );
  });

  it("explains a failed load and opens the form on retry", async () => {
    let failing = true;
    mockApi((url) => {
      if (url.pathname !== MAYA_PATH) return undefined;
      if (!failing) return { body: maya };
      return {
        status: 500,
        body: {
          error: { code: "INTERNAL_ERROR", message: "Something went wrong. Please try again." },
        },
      };
    });
    const user = renderApp(`/patients/${maya.id}/edit`);

    expect(await screen.findByRole("alert")).toHaveTextContent("Could not load this patient");

    failing = false;
    await user.click(screen.getByRole("button", { name: "Try again" }));

    await waitFor(() => expect(field(/First name/)).toHaveValue("Maya"));
  });
});
