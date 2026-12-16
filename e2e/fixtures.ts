import { test as base, expect, type Locator, type Page } from "@playwright/test";
import type { Patient, PatientInput, PatientStatus } from "@patient-records/shared";
import { createPool } from "../server/src/db/pool.js";
import { resetAndSeed } from "../server/src/seed/seedDatabase.js";
import { SeedRepository } from "../server/src/seed/seedRepository.js";
import { TEST_DATABASE_URL } from "../server/test/testDatabase.js";

const writesDocs = process.env.E2E_DOCS === "true";

/** The screens to show for a step, by device. A single screen needs no label. */
type Screens = Record<string, Page>;

/** One thing a provider does. In a docs run its title and final screen go into docs/testing.md. */
type Step = (title: string, body: () => Promise<void>, screens?: Screens) => Promise<void>;

/** Arranges data through the API, so a test only spends time on the page it is about. */
interface PatientApi {
  /** Adds a patient. Anything but the name may be left out, as the API allows. */
  add(patient: NewPatient): Promise<Patient>;
  /** Moves a patient through these statuses, one after the other. */
  move(patient: Patient, ...statuses: PatientStatus[]): Promise<Patient>;
  get(patient: Patient): Promise<Patient>;
  all(): Promise<Patient[]>;
}

type NewPatient = Pick<PatientInput, "firstName" | "lastName"> &
  Partial<Omit<PatientInput, "address">> & { address?: Partial<PatientInput["address"]> };

interface TestFixtures {
  seededDatabase: void;
  patients: PatientApi;
  step: Step;
}

interface WorkerFixtures {
  seedStore: SeedRepository;
}

export const test = base.extend<TestFixtures, WorkerFixtures>({
  seedStore: [
    async ({ browserName: _ }, use) => {
      const db = createPool(TEST_DATABASE_URL);
      await use(new SeedRepository(db));
      await db.end();
    },
    { scope: "worker" },
  ],

  /** Every test starts from the same 60 fictional patients. */
  seededDatabase: [
    async ({ seedStore }, use) => {
      await resetAndSeed(seedStore);
      await use();
    },
    { auto: true },
  ],

  patients: async ({ request, seededDatabase: _ }, use) => {
    await use({
      async add(patient) {
        const response = await request.post("/api/patients", { data: patient });
        expect(response.status(), await response.text()).toBe(201);
        return response.json();
      },
      async move(patient, ...statuses) {
        let moved = patient;
        for (const status of statuses) {
          const response = await request.patch(`/api/patients/${patient.id}`, { data: { status } });
          expect(response.status(), await response.text()).toBe(200);
          moved = await response.json();
        }
        return moved;
      },
      async get(patient) {
        const response = await request.get(`/api/patients/${patient.id}`);
        expect(response.status(), await response.text()).toBe(200);
        return response.json();
      },
      async all() {
        const response = await request.get("/api/patients", { params: { pageSize: 100 } });
        const { data, total } = await response.json();
        expect(data).toHaveLength(total);
        return data;
      },
    });
  },

  step: async ({ page }, use, testInfo) => {
    await use((title, body, screens = { "": page }) =>
      test.step(
        title,
        async () => {
          await body();
          if (!writesDocs) return;
          for (const [label, screen] of Object.entries(screens)) {
            await testInfo.attach(label, {
              body: await takeStableScreenshot(screen),
              contentType: "image/png",
            });
          }
        },
        // A failure points at the line in the test, not at this wrapper.
        { box: true },
      ),
    );
  },
});

export { expect };

/**
 * A screenshot that is the same on any day. Whatever depends on today's date is
 * greyed out: ages, "5 days ago" and the added and updated times. Whole cells and
 * lines are, not just the words, so the boxes keep their size when the words
 * change. It is done with a style and not with Playwright's `mask`, which would
 * also cover a menu that is open over the text. Notifications are hidden,
 * because they leave after a few seconds.
 */
async function takeStableScreenshot(page: Page): Promise<Buffer> {
  const setGrey = async (grey: boolean) => {
    for (const locator of dateDependentText(page)) {
      await locator.evaluateAll(
        (elements, on) => elements.forEach((element) => element.toggleAttribute("data-grey", on)),
        grey,
      );
    }
  };

  await setGrey(true);
  const screenshot = await page.screenshot({
    animations: "disabled",
    style: `
      [data-grey], [data-grey] * { color: transparent !important; background: #dee2e6 !important; }
      .mantine-Notifications-root { visibility: hidden; }
    `,
  });
  await setGrey(false);
  return screenshot;
}

function dateDependentText(page: Page): Locator[] {
  return [
    page.getByRole("cell", { name: /years? old$/ }),
    page.getByRole("cell", { name: /^(Today|Yesterday|\d+ days ago)$/ }),
    page.getByRole("definition").filter({ hasText: /years? old$/ }),
    page.getByRole("paragraph").filter({ hasText: /^Added .+ Last updated/ }),
  ];
}
