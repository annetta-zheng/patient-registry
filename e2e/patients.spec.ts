import type { Locator, Page } from "@playwright/test";
import { formatListName, type Patient } from "@patient-records/shared";
import { expect, test } from "./fixtures.js";

/**
 * What a provider does, from the first inquiry to a patient in care. Data is
 * arranged through the API; everything else happens on the page, found by role
 * and accessible name as a screen reader would. Nothing here checks text that
 * depends on today's date.
 *
 * Titles and steps become the walkthrough in docs/testing.md (`npm run e2e:docs`), so they are
 * written for a provider to read.
 */

const ADDRESS = {
  line1: "412 Alder St",
  city: "Long Beach",
  state: "CA",
  postalCode: "90802",
} as const;

const field = (page: Page, name: string) => page.getByRole("textbox", { name, exact: true });
const button = (page: Page | Locator, name: string | RegExp) =>
  page.getByRole("button", { name, exact: true });
const dialog = (page: Page) => page.getByRole("dialog");
const paragraph = (page: Page | Locator, text: string | RegExp) =>
  page.getByRole("paragraph").filter({ hasText: text });

/** The list's rows, without the header. */
const patientRows = (page: Page) =>
  page.getByRole("row").filter({ has: page.getByRole("cell").getByRole("link") });
const patientLinks = (page: Page) => page.getByRole("cell").getByRole("link");
const rowOf = (page: Page, listName: string) =>
  page.getByRole("row").filter({ has: page.getByRole("link", { name: listName, exact: true }) });

const statusPicker = (page: Page) => page.getByRole("combobox", { name: "Change status" });

/** The patient page shows the name as its heading with the status badge right after it. */
async function expectPatientPage(page: Page, fullName: string, status: string) {
  await expect(page.getByRole("main")).toMatchAriaSnapshot(`
    - heading "${fullName}" [level=1]
    - text: ${status}
    - link "Edit"
  `);
}

async function openPatient(page: Page, patient: Patient) {
  await page.goto(`/patients/${patient.id}`);
  await expect(page.getByRole("link", { name: "Edit", exact: true })).toBeVisible();
}

/**
 * The picker is disabled while a change is saved, and only sometimes keeps the
 * focus through that, so the focus is cleared to leave the same screen every time.
 */
async function waitForStatusSaved(page: Page) {
  await expect(statusPicker(page)).toBeEnabled();
  await statusPicker(page).blur();
}

async function search(page: Page, name: string) {
  await page.getByRole("textbox", { name: "Search patients by name" }).fill(name);
}

test("Add an inquiry with only a name", async ({ page, step }) => {
  await step("Open the patient list", async () => {
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "Patients", level: 1 })).toBeVisible();
    await expect(patientRows(page)).toHaveCount(25);
  });

  await step("Choose Add patient", async () => {
    await page.getByRole("link", { name: "Add patient" }).click();
    await expect(page.getByRole("heading", { name: "Add patient", level: 1 })).toBeVisible();
  });

  await step("Enter a first and last name, and nothing else", async () => {
    await field(page, "First name").fill("Ada");
    await field(page, "Last name").fill("Abbott");
    await expect(page.getByRole("combobox", { name: "Status" })).toHaveValue("Inquiry");
  });

  await step("Save the inquiry", async () => {
    await button(page, "Add patient").click();
    await expectPatientPage(page, "Ada Abbott", "Inquiry");
  });

  await step("Find it in the list, with a note of what is missing", async () => {
    await page.getByRole("link", { name: "All patients" }).click();
    const row = rowOf(page, "Abbott, Ada");
    await expect(paragraph(row, "Missing date of birth, address")).toBeVisible();
    await expect(row.getByRole("cell", { name: "Inquiry", exact: true })).toBeVisible();
  });
});

test("Submit an empty form and see what is needed", async ({ page, step }) => {
  await step("Open the form to add a patient", async () => {
    await page.goto("/patients/new");
    await expect(field(page, "First name")).toBeVisible();
  });

  await step("Save without filling anything in: only the names are asked for", async () => {
    await button(page, "Add patient").click();
    await expect(page.getByRole("alert")).toContainText("2 fields need your attention.");
    await expect(field(page, "First name")).toHaveAccessibleDescription("First name is required.");
    await expect(field(page, "Last name")).toHaveAccessibleDescription("Last name is required.");

    const inputs = page.getByRole("textbox").or(page.getByRole("combobox"));
    const invalid = await inputs.evaluateAll((elements) =>
      elements
        .filter((element) => element.getAttribute("aria-invalid") === "true")
        .map((element) => (element as HTMLInputElement).labels?.[0]?.textContent),
    );
    expect(invalid).toEqual(["First name *", "Last name *"]);
  });

  await step("Start typing: the cursor is already in the first name", async () => {
    await expect(field(page, "First name")).toBeFocused();
    await page.keyboard.type("Ada");
    await expect(field(page, "First name")).toHaveValue("Ada");
    await expect(field(page, "First name")).not.toHaveAccessibleDescription(/required/);
  });
});

test("Enter a ZIP code to fill in the city and state", async ({ page, step }) => {
  const city = field(page, "City");
  const state = page.getByRole("combobox", { name: "State" });
  const useThis = button(page, "Use Anaheim, CA for city and state");

  await step("Open the form to add a patient", async () => {
    await page.goto("/patients/new");
    await expect(city).toHaveValue("");
  });

  await step("Enter a ZIP code: the city and state fill in", async () => {
    await field(page, "ZIP code").fill("90802");
    await expect(city).toHaveValue("Long Beach");
    await expect(state).toHaveValue("California");
  });

  await step(
    "Change the city, then the ZIP code: the typed city stays, and Use this is offered",
    async () => {
      await city.fill("Lakewood");
      await field(page, "ZIP code").fill("92801");
      await expect(useThis).toHaveText("Use this");
      await expect(city).toHaveValue("Lakewood");
      await expect(state).toHaveValue("California");
    },
  );

  await step("Choose Use this: the ZIP code's city replaces it", async () => {
    await useThis.click();
    await expect(city).toHaveValue("Anaheim");
    await expect(state).toHaveValue("California");
    await expect(useThis).toBeHidden();
  });
});

test("Complete an onboarding patient and make them Active", async ({ page, step, patients }) => {
  const ines = await patients.add({
    firstName: "Ines",
    lastName: "Moreno",
    dateOfBirth: "2018-04-17",
    status: "Onboarding",
    address: { ...ADDRESS, line1: null },
  });
  const active = page.getByRole("option", { name: "Active", exact: true });

  await step("Open the patient", async () => {
    await openPatient(page, ines);
    await expectPatientPage(page, "Ines Moreno", "Onboarding");
  });

  await step("Open the status picker: Active cannot be chosen", async () => {
    await statusPicker(page).click();
    await expect(active).toBeDisabled();
  });

  await step("Close the picker: the reason is below it", async () => {
    await page.keyboard.press("Escape");
    await expect(active).toBeHidden();
    await expect(statusPicker(page)).toHaveAccessibleDescription(
      "Active needs a street address first.",
    );
    await expect(paragraph(page, "Active needs a street address first.")).toBeInViewport();
  });

  await step("Edit the patient and add the street address", async () => {
    await page.getByRole("link", { name: "Edit", exact: true }).click();
    await field(page, "Street address").fill("412 Alder St");
  });

  await step("Save the changes", async () => {
    await button(page, "Save changes").click();
    await expectPatientPage(page, "Ines Moreno", "Onboarding");
    await expect(page.getByRole("alert", { name: /Details needed/ })).toBeHidden();
  });

  await step("Open the status picker: Active can now be chosen", async () => {
    await statusPicker(page).click();
    await expect(active).toBeEnabled();
  });

  await step("Change status to Active", async () => {
    await active.click();
    await expectPatientPage(page, "Ines Moreno", "Active");
    await waitForStatusSaved(page);
  });
});

test("See only the statuses a patient can move to", async ({ page, step, patients }) => {
  const inquiry = await patients.add({ firstName: "Noor", lastName: "Haddad", status: "Inquiry" });
  const churned = await patients.add({
    firstName: "Felix",
    lastName: "Lindgren",
    dateOfBirth: "2016-09-02",
    status: "Churned",
    address: ADDRESS,
  });
  const options = page.getByRole("option");

  await step("Open an inquiry", async () => {
    await openPatient(page, inquiry);
    await expectPatientPage(page, "Noor Haddad", "Inquiry");
  });

  await step("Open the status picker: an Inquiry can only move to Onboarding", async () => {
    await statusPicker(page).click();
    await expect(options).toHaveText(["Inquiry", "Onboarding"]);
    await expect(page.getByRole("option", { name: "Inquiry", selected: true })).toBeVisible();
    await options.last().scrollIntoViewIfNeeded();
  });

  await step("Open a patient who left the practice", async () => {
    await openPatient(page, churned);
    await expectPatientPage(page, "Felix Lindgren", "Churned");
  });

  await step("Open the status picker: they can return to Onboarding or Active", async () => {
    await statusPicker(page).click();
    await expect(options).toHaveText(["Onboarding", "Active", "Churned"]);
    await expect(page.getByRole("option", { name: "Churned", selected: true })).toBeVisible();
    await expect(page.getByRole("option", { name: "Active" })).toBeEnabled();
  });
});

test("Delete a junk inquiry, but not a patient who has started", async ({
  page,
  step,
  patients,
}) => {
  const junk = await patients.add({ firstName: "Asdf", lastName: "Qwerty" });
  const onboarding = await patients.add({
    firstName: "Ines",
    lastName: "Moreno",
    status: "Onboarding",
  });
  // Active by mistake or not, then moved back one step at a time: the record of care stays.
  const wasActive = await patients.move(
    await patients.add({
      firstName: "Theo",
      lastName: "Marsh",
      dateOfBirth: "2015-06-21",
      status: "Active",
      address: ADDRESS,
    }),
    "Onboarding",
    "Inquiry",
  );

  await step("Open a junk inquiry", async () => {
    await openPatient(page, junk);
    await expectPatientPage(page, "Asdf Qwerty", "Inquiry");
  });

  await step("Choose Delete: the app asks to confirm", async () => {
    await button(page, "Delete").click();
    await expect(page.getByRole("dialog", { name: "Delete Asdf Qwerty?" })).toBeVisible();
    await expect(button(dialog(page), "Keep patient")).toBeFocused();
  });

  await step("Confirm: the list opens", async () => {
    await button(dialog(page), "Delete patient").click();
    await expect(page.getByRole("heading", { name: "Patients", level: 1 })).toBeVisible();
    await expect(patientRows(page)).toHaveCount(25);
  });

  await step("Search for the inquiry: it is gone", async () => {
    await search(page, "qwerty");
    await expect(page.getByRole("heading", { name: "No patients match" })).toBeVisible();
  });

  await step(
    "Open a patient in onboarding: there is no Delete button, and the page says why",
    async () => {
      await openPatient(page, onboarding);
      await expectPatientPage(page, "Ines Moreno", "Onboarding");
      const reason = paragraph(page, /^Only an Inquiry can be deleted\./);
      await expect(reason).toBeVisible();
      await expect(button(page, "Delete")).toHaveCount(0);
      await reason.scrollIntoViewIfNeeded();
    },
  );

  await step(
    "Open an inquiry who was Active before: there is no Delete either, because they received care",
    async () => {
      await openPatient(page, wasActive);
      await expectPatientPage(page, "Theo Marsh", "Inquiry");
      const reason = paragraph(page, /^This patient has been Active, so the record is kept/);
      await expect(reason).toBeVisible();
      await expect(button(page, "Delete")).toHaveCount(0);
      await reason.scrollIntoViewIfNeeded();
    },
  );
});

test("Search by name and filter by status", async ({ page, step, patients }) => {
  // Four patients match "oka", in three statuses; only one of them is also a "maya".
  await patients.add({ firstName: "Maya", lastName: "Okafor", status: "Onboarding" });
  await patients.add({ firstName: "Jonah", lastName: "Okafor" });
  await patients.add({ firstName: "Lily", lastName: "Okada" });
  await patients.add({
    firstName: "Ren",
    lastName: "Nakaoka",
    dateOfBirth: "2017-02-11",
    status: "Active",
    address: ADDRESS,
  });

  // The radio buttons have no size of their own, so they are chosen as a keyboard user would.
  const chooseFilter = (name: string) =>
    page.getByRole("radio", { name, exact: true }).press("Space");

  await step("Open the patient list", async () => {
    await page.goto("/patients");
    await expect(patientRows(page)).toHaveCount(25);
  });

  await step('Search for "maya oka"', async () => {
    await search(page, "maya oka");
    await expect(patientLinks(page)).toHaveText(["Okafor, Maya"]);
  });

  await step('Search for "oka": each status shows how many match', async () => {
    await search(page, "oka");
    await expect(page.getByRole("radio", { name: "All 4", exact: true })).toBeChecked();
    await expect(patientRows(page)).toHaveCount(4);
  });

  const COUNTS = { Inquiry: 2, Onboarding: 1, Active: 1, Churned: 0 };
  for (const [status, count] of Object.entries(COUNTS)) {
    await step(`Filter by ${status}: the list shows the ${count} it counted`, async () => {
      await chooseFilter(`${status} ${count}`);
      await expect(page).toHaveURL((url) => url.searchParams.get("status") === status);
      await expect(patientRows(page)).toHaveCount(count);
      await expect(page.getByRole("cell", { name: status, exact: true })).toHaveCount(count);
      if (count === 0) {
        await expect(page.getByRole("heading", { name: "No patients match" })).toBeVisible();
      }
    });
  }

  await step("Filter by Inquiry and reload: the search and filter are kept", async () => {
    await chooseFilter("Inquiry 2");
    await expect(patientRows(page)).toHaveCount(2);
    await page.reload();
    await expect(page.getByRole("textbox", { name: "Search patients by name" })).toHaveValue("oka");
    await expect(page.getByRole("radio", { name: "Inquiry 2", exact: true })).toBeChecked();
    await expect(patientLinks(page)).toHaveText(["Okada, Lily", "Okafor, Jonah"]);
  });

  await step("Open one of them", async () => {
    await page.getByRole("link", { name: "Okada, Lily", exact: true }).click();
    await expectPatientPage(page, "Lily Okada", "Inquiry");
  });

  await step("Go back to All patients: the search and filter are still there", async () => {
    await page.getByRole("link", { name: "All patients" }).click();
    await expect(page.getByRole("textbox", { name: "Search patients by name" })).toHaveValue("oka");
    await expect(page.getByRole("radio", { name: "Inquiry 2", exact: true })).toBeChecked();
    await expect(patientLinks(page)).toHaveText(["Okada, Lily", "Okafor, Jonah"]);
  });
});

test("Sort the list and go through its pages", async ({ page, step, patients }) => {
  const oldestFirst = (await patients.all())
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    .map(formatListName);
  const newestFirst = [...oldestFirst].reverse();
  const showing = (text: string) => page.getByRole("status").filter({ hasText: text });
  const sortByAdded = page
    .getByRole("columnheader", { name: /^Added/ })
    .getByRole("button", { name: /^Added/ });

  await step("Open the patient list: 25 to a page", async () => {
    await page.goto("/patients");
    await expect(patientRows(page)).toHaveCount(25);
    await expect(showing("Showing 1 to 25 of 60 patients")).toBeVisible();
  });

  await step("Sort by date added, oldest first", async () => {
    await sortByAdded.click();
    await expect(patientLinks(page)).toHaveText(oldestFirst.slice(0, 25));
  });

  await step("Sort again, newest first", async () => {
    await sortByAdded.click();
    await expect(patientLinks(page)).toHaveText(newestFirst.slice(0, 25));
  });

  await step("Go to the second page", async () => {
    await button(page, "Page 2").click();
    await expect(patientLinks(page)).toHaveText(newestFirst.slice(25, 50));
    await expect(showing("Showing 26 to 50 of 60 patients")).toBeInViewport();
  });

  await step("Type page 99 in the address bar: the last page opens", async () => {
    const address = new URL(page.url());
    address.searchParams.set("page", "99");
    await page.goto(address.href);
    await expect(patientLinks(page)).toHaveText(newestFirst.slice(50));
    await expect(showing("Showing 51 to 60 of 60 patients")).toBeVisible();
    await showing("Showing 51 to 60 of 60 patients").scrollIntoViewIfNeeded();
    await expect(page).toHaveURL((url) => url.searchParams.get("page") === "3");
  });
});

test("Be warned about a possible duplicate", async ({ page, step, patients }) => {
  const existing = await patients.add({
    firstName: "Theo",
    lastName: "Lindqvist",
    dateOfBirth: "2018-04-17",
    status: "Onboarding",
    address: ADDRESS,
  });
  const warning = page.getByRole("dialog", { name: "This patient may already be here" });

  await step("Enter an existing patient's name and date of birth", async () => {
    await page.goto("/patients/new");
    await field(page, "First name").fill("Theo");
    await field(page, "Last name").fill("Lindqvist");
    await field(page, "Date of birth").fill("04/17/2018");
    await page.keyboard.press("Tab");
    await expect(field(page, "Date of birth")).toHaveValue("04/17/2018");
  });

  await step("Save: the app shows the patient who may be the same", async () => {
    await button(page, "Add patient").click();
    await expect(warning.getByRole("listitem")).toHaveText([
      "Theo Lindqvist · Apr 17, 2018 · Onboarding · Long Beach, CA",
    ]);
    await expect(warning.getByRole("link", { name: "Theo Lindqvist" })).toHaveAttribute(
      "href",
      `/patients/${existing.id}`,
    );
  });

  await step("Go back: the form is as it was", async () => {
    await button(warning, "Go back").click();
    await expect(warning).toBeHidden();
    await expect(field(page, "First name")).toHaveValue("Theo");
    await expect(field(page, "Last name")).toHaveValue("Lindqvist");
    await expect(field(page, "Date of birth")).toHaveValue("04/17/2018");
  });

  await step("Save again and choose Add anyway", async () => {
    await button(page, "Add patient").click();
    await button(warning, "Add anyway").click();
    await expectPatientPage(page, "Theo Lindqvist", "Inquiry");
  });

  await step("Find both patients in the list, sorted by status", async () => {
    await page.getByRole("link", { name: "All patients" }).click();
    await search(page, "lindqvist");
    await expect(patientLinks(page)).toHaveText(["Lindqvist, Theo", "Lindqvist, Theo"]);
    // Two equal names are listed in no particular order, so sort by what tells them apart.
    await button(page, /^Status/).click();
    await expect(page.getByRole("cell", { name: /^(Inquiry|Onboarding)$/ })).toHaveText([
      "Inquiry",
      "Onboarding",
    ]);
  });
});

test("Correct a patient's details", async ({ page, step, patients }) => {
  const original = await patients.add({
    firstName: "Mara",
    middleName: "June",
    lastName: "Ellisson",
    dateOfBirth: "2017-03-08",
    status: "Active",
    address: { ...ADDRESS, line2: "Apt 3B" },
  });
  const useAnaheim = button(page, "Use Anaheim, CA for city and state");

  await step("Open an Active patient and choose Edit", async () => {
    await openPatient(page, original);
    await page.getByRole("link", { name: "Edit", exact: true }).click();
    await expect(field(page, "Last name")).toHaveValue("Ellisson");
  });

  await step("Correct the last name and date of birth, and clear the middle name", async () => {
    await field(page, "Last name").fill("Ellison");
    await field(page, "Middle name (optional)").fill("");
    await field(page, "Date of birth").fill("03/09/2017");
    await expect(field(page, "Middle name (optional)")).toHaveValue("");
  });

  await step("Replace the address: the new ZIP code offers its city", async () => {
    await field(page, "Street address").fill("88 Harbor Blvd");
    await field(page, "Apartment, suite or unit (optional)").fill("");
    await field(page, "ZIP code").fill("92801");
    await useAnaheim.click();
    await expect(field(page, "City")).toHaveValue("Anaheim");
  });

  await step("Save the changes: the patient page shows them", async () => {
    await button(page, "Save changes").click();
    await expectPatientPage(page, "Mara Ellison", "Active");
  });

  await step("Reload the page: every change was stored, and nothing else moved", async () => {
    await page.reload();
    await expectPatientPage(page, "Mara Ellison", "Active");
    const main = page.getByRole("main");
    await expect(main.getByText("88 Harbor Blvd")).toBeVisible();
    await expect(main.getByText("Anaheim, CA 92801")).toBeVisible();
    await expect(main.getByText("412 Alder St")).toHaveCount(0);
    await expect(main.getByText("Apt 3B")).toHaveCount(0);
    await expect(main.getByText("Mar 9, 2017")).toBeVisible();

    expect(await patients.get(original)).toMatchObject({
      firstName: "Mara",
      middleName: null,
      lastName: "Ellison",
      dateOfBirth: "2017-03-09",
      status: "Active",
      address: {
        line1: "88 Harbor Blvd",
        line2: null,
        city: "Anaheim",
        state: "CA",
        postalCode: "92801",
      },
      version: original.version + 1,
    });
  });
});

test("Keep what was typed when a save fails", async ({ page, step, patients }) => {
  const before = (await patients.all()).length;
  // The server fails for as long as this is true, the way it would during an outage.
  let serverIsDown = true;
  await page.route("**/api/patients", (route) =>
    serverIsDown && route.request().method() === "POST"
      ? route.fulfill({
          status: 500,
          json: {
            error: { code: "INTERNAL_ERROR", message: "Something went wrong. Please try again." },
          },
        })
      : route.fallback(),
  );

  await step("Fill in a new patient with a full address", async () => {
    await page.goto("/patients/new");
    await field(page, "First name").fill("Priya");
    await field(page, "Last name").fill("Raman");
    await field(page, "Date of birth").fill("06/02/2019");
    await field(page, "Street address").fill("27 Cedar Ct");
    await field(page, "ZIP code").fill("90802");
    await expect(field(page, "City")).toHaveValue("Long Beach");
  });

  await step(
    "Save while the server is failing: the form says so and keeps everything",
    async () => {
      await button(page, "Add patient").click();
      const alert = page.getByRole("alert");
      await expect(alert).toContainText("The patient was not saved");
      await expect(alert).toContainText("Something went wrong. Please try again.");
      await expect(field(page, "First name")).toHaveValue("Priya");
      await expect(field(page, "Last name")).toHaveValue("Raman");
      await expect(field(page, "Date of birth")).toHaveValue("06/02/2019");
      await expect(field(page, "Street address")).toHaveValue("27 Cedar Ct");
      await expect(field(page, "City")).toHaveValue("Long Beach");
      await expect(button(page, "Add patient")).toBeEnabled();
    },
  );

  await step("Save again once the server is back: the patient is added", async () => {
    serverIsDown = false;
    await button(page, "Add patient").click();
    await expectPatientPage(page, "Priya Raman", "Inquiry");
  });

  await step("Search the list: the patient is there once", async () => {
    await page.getByRole("link", { name: "All patients" }).click();
    await search(page, "raman");
    await expect(patientLinks(page)).toHaveText(["Raman, Priya"]);
    expect(await patients.all()).toHaveLength(before + 1);
  });
});

test("Be asked before leaving a form with unsaved changes", async ({ page, step }) => {
  const leaveDialog = page.getByRole("dialog", { name: "Leave without saving?" });

  await step("Choose Add patient from the list and type a name", async () => {
    await page.goto("/patients");
    await page.getByRole("link", { name: "Add patient" }).click();
    await field(page, "First name").fill("Jordan");
    await field(page, "Last name").fill("Reyes");
  });

  await step("Choose Cancel: the app asks first, with Keep editing in focus", async () => {
    await button(page, "Cancel").click();
    await expect(leaveDialog).toBeVisible();
    await expect(button(leaveDialog, "Keep editing")).toBeFocused();
  });

  await step("Choose Keep editing: the form is as it was typed", async () => {
    await button(leaveDialog, "Keep editing").click();
    await expect(leaveDialog).toBeHidden();
    await expect(field(page, "First name")).toHaveValue("Jordan");
    await expect(field(page, "Last name")).toHaveValue("Reyes");
  });

  await step("Press the browser's Back button: the app asks again", async () => {
    await page.goBack();
    await expect(leaveDialog).toBeVisible();
    await expect(field(page, "First name")).toHaveValue("Jordan");
  });

  await step("Choose Discard changes: the list opens, and nothing was saved", async () => {
    await button(leaveDialog, "Discard changes").click();
    await expect(page.getByRole("heading", { name: "Patients", level: 1 })).toBeVisible();
    await search(page, "reyes");
    await expect(page.getByRole("heading", { name: "No patients match" })).toBeVisible();
  });
});

test("Edit the same patient on two devices", async ({ page: first, browser, step, patients }) => {
  const lena = await patients.add({
    firstName: "Lena",
    lastName: "Fischer",
    dateOfBirth: "2018-04-17",
    status: "Onboarding",
    address: ADDRESS,
  });
  // A second browser context shares nothing with the first, like the provider's other device.
  const secondContext = await browser.newContext();
  const second = await secondContext.newPage();
  const both = { "First device": first, "Second device": second };

  const choice = (group: string, name: string) =>
    dialog(first).getByRole("radiogroup", { name: group }).getByRole("radio", { name });
  const saveChoices = button(dialog(first), "Save");
  const openToEdit = async (page: Page) => {
    await page.goto(`/patients/${lena.id}/edit`);
    await expect(field(page, "Last name")).toHaveValue("Fischer");
  };

  await step(
    "Open the same patient on both devices: to edit on the first, to view on the second",
    async () => {
      await openToEdit(first);
      await openPatient(second, lena);
      await expectPatientPage(second, "Lena Fischer", "Onboarding");
    },
    both,
  );

  await step(
    "Change status to Active on the second device",
    async () => {
      await statusPicker(second).click();
      await second.getByRole("option", { name: "Active" }).click();
      await expectPatientPage(second, "Lena Fischer", "Active");
      await waitForStatusSaved(second);
    },
    both,
  );

  await step(
    "Clear the date of birth on the first device: saving asks which of the two changes to keep",
    async () => {
      await button(first, "Clear date of birth").click();
      await expect(field(first, "Date of birth")).toHaveValue("");
      await button(first, "Save changes").click();
      await expect(dialog(first)).toHaveAccessibleName(
        "This patient was changed while you were editing",
      );
      await expect(dialog(first).getByRole("radiogroup")).toHaveCount(2);
      await expect(choice("Date of birth", "Entered here: blank")).toBeVisible();
      await expect(choice("Status", "Already saved: Active")).toBeVisible();
      await expect(saveChoices).toBeDisabled();
    },
    both,
  );

  await step(
    "Keep Active without a date of birth: refused, with the reason",
    async () => {
      await choice("Date of birth", "Entered here: blank").check();
      await choice("Status", "Already saved: Active").check();
      await expect(dialog(first).getByRole("alert")).toContainText("Active needs a date of birth.");
      await expect(saveChoices).toBeDisabled();
    },
    both,
  );

  await step(
    "Keep the saved date of birth instead: the patient is saved",
    async () => {
      await choice("Date of birth", "Already saved: Apr 17, 2018").check();
      await saveChoices.click();
      await expectPatientPage(first, "Lena Fischer", "Active");
      await expect(
        first.getByRole("definition").filter({ hasText: /^Apr 17, 2018$/ }),
      ).toBeVisible();
    },
    both,
  );

  await step(
    "Open the patient to edit on both devices",
    async () => {
      await openToEdit(first);
      await openToEdit(second);
    },
    both,
  );

  await step(
    "Save a new street address on the second device",
    async () => {
      await field(second, "Street address").fill("500 Pine St");
      await button(second, "Save changes").click();
      await expectPatientPage(second, "Lena Fischer", "Active");
    },
    both,
  );

  await step(
    "Save a middle name on the first device: both changes are kept, and nothing is asked",
    async () => {
      await field(first, "Middle name (optional)").fill("Marie");
      await button(first, "Save changes").click();
      // Reaching the patient's page means nothing was asked: a dialog would have held the save.
      await expectPatientPage(first, "Lena Marie Fischer", "Active");
      await expect(dialog(first)).toHaveCount(0);
      await expect(first.getByRole("main")).toContainText("500 Pine St");

      await second.reload();
      await expectPatientPage(second, "Lena Marie Fischer", "Active");
    },
    both,
  );
});
