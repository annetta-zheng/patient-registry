import path from "node:path";
import { fileURLToPath } from "node:url";
import type { Page } from "@playwright/test";
import { formatFullName, type Patient, type PatientStatus } from "@patient-records/shared";
import { expect, test } from "./fixtures.js";

/**
 * The pictures in the README (docs/screenshots). They are taken only by
 * `npm run e2e:docs`, from the same 60 fictional patients every time, so a
 * change to the interface cannot leave an old picture behind. They are not
 * part of the walkthrough in docs/testing.md.
 *
 * Unlike the walkthrough's screenshots, nothing is greyed out, so an age or an
 * "added" time can differ from one day's run to the next.
 */

const SCREENSHOTS_DIR = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../docs/screenshots",
);

// Sharp on a high-density screen, and tall enough for a whole patient page.
test.use({ viewport: { width: 1280, height: 860 }, deviceScaleFactor: 1.5 });

/** Saves docs/screenshots/<name>.png: the whole page, or only the first screen of a long one. */
async function capture(page: Page, name: string, { wholePage = true } = {}) {
  await page.screenshot({
    path: path.join(SCREENSHOTS_DIR, `${name}.png`),
    fullPage: wholePage,
    animations: "disabled",
    // Notifications leave after a few seconds, so they are never in a picture.
    style: ".mantine-Notifications-root { visibility: hidden; }",
  });
}

/** The first patient with this status in the roster, by last name. */
function firstWith(roster: Patient[], status: PatientStatus): Patient {
  const patient = roster
    .filter((candidate) => candidate.status === status)
    .sort((a, b) => formatFullName(a).localeCompare(formatFullName(b)))[0];
  if (!patient) throw new Error(`The roster has no ${status} patient.`);
  return patient;
}

async function openPatient(page: Page, patient: Patient) {
  await page.goto(`/patients/${patient.id}`);
  await expect(page.getByRole("heading", { name: formatFullName(patient) })).toBeVisible();
}

const field = (page: Page, name: string) => page.getByRole("textbox", { name, exact: true });

test("patient-list", async ({ page }) => {
  await page.goto("/patients");
  await expect(page.getByRole("cell").getByRole("link")).toHaveCount(25);
  await capture(page, "patient-list", { wholePage: false });
});

test("add-patient", async ({ page }) => {
  await page.goto("/patients/new");
  await field(page, "First name").fill("Jordan");
  await field(page, "Last name").fill("Reyes");
  await field(page, "ZIP code").fill("90802");
  await expect(field(page, "City")).toHaveValue("Long Beach");
  await capture(page, "add-patient");
});

test("validation", async ({ page }) => {
  await page.goto("/patients/new");
  await page.getByRole("button", { name: "Add patient", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("2 fields need your attention.");
  await capture(page, "validation");
});

test("duplicate-warning", async ({ page, patients }) => {
  const existing = firstWith(await patients.all(), "Active");
  const [year, month, day] = existing.dateOfBirth!.split("-");

  await page.goto("/patients/new");
  await field(page, "First name").fill(existing.firstName);
  await field(page, "Last name").fill(existing.lastName);
  await field(page, "Date of birth").fill(`${month}/${day}/${year}`);
  await page.getByRole("button", { name: "Add patient", exact: true }).click();
  await expect(
    page.getByRole("dialog", { name: "This patient may already be here" }),
  ).toBeVisible();
  await capture(page, "duplicate-warning");
});

test("inquiry-detail", async ({ page, patients }) => {
  await openPatient(page, firstWith(await patients.all(), "Inquiry"));
  await expect(page.getByRole("button", { name: "Delete", exact: true })).toBeVisible();
  await capture(page, "inquiry-detail");
});

test("quick-status", async ({ page, patients }) => {
  await openPatient(page, firstWith(await patients.all(), "Inquiry"));
  await page.getByRole("combobox", { name: "Change status" }).click();
  await expect(page.getByRole("option", { name: "Onboarding" })).toBeVisible();
  await capture(page, "quick-status");
});

test("edit-onboarding", async ({ page, patients }) => {
  const onboarding = firstWith(await patients.all(), "Onboarding");
  await page.goto(`/patients/${onboarding.id}/edit`);
  await expect(field(page, "Last name")).toHaveValue(onboarding.lastName);
  await expect(page.getByText("Active needs a street address first.")).toBeVisible();
  await capture(page, "edit-onboarding");
});

test("patient-detail", async ({ page, patients }) => {
  await openPatient(page, firstWith(await patients.all(), "Active"));
  await expect(page.getByText(/^Only an Inquiry can be deleted\./)).toBeVisible();
  await capture(page, "patient-detail");
});
