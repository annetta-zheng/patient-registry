/**
 * Builds `src/seed/patients.json`: the fictional patients the app starts with.
 *
 * Nobody in the output is a real person. The source is `patients.csv` from the
 * Kaggle dataset "CA Hospital Dataset - Q1 2025" by Rajkumar K P, which its
 * author describes as completely synthetic and publishes under CC0 (public
 * domain), so a sample may be redistributed. Only the sample is committed, not
 * the 9 MB source file.
 *
 * The app is for ABA / autism-care practices, whose patients are children, so:
 *
 *   - Patients are sampled from rows whose date of birth makes them 16 or
 *     younger on REFERENCE_DATE, which keeps every one of them under 18 for at
 *     least a year after the file was generated. The `dob` column is day-first
 *     (DD-MM-YYYY). The `age` column is ignored: it disagrees with `dob`.
 *   - Every patient lives in one metro area, Los Angeles-Long Beach-Anaheim,
 *     as the families of one practice would. Each seeded city and state must
 *     agree with its ZIP code according to the app's own ZIP lookup (the one
 *     that fills in the form), or the generator stops. In the source, some
 *     cities carry a ZIP from a neighbouring town (Portland with 97035, which
 *     is Lake Oswego), which is one more reason to keep to one area.
 *   - Only first_name, last_name, dob, address, city, state and zip are read.
 *     The other columns are ignored; some are incoherent for children (marital
 *     status), and they are not part of this app.
 *   - Records arrive in stages, as they do from a family inquiry form:
 *       Inquiry     name and ZIP code only
 *       Onboarding  name, date of birth, city, state and ZIP, but no street yet
 *       Active      complete: the app requires it
 *       Churned     complete
 *     About one row in ten in the source has no address at all (no street,
 *     city, state or ZIP). Those rows supply the Inquiry and Onboarding
 *     patients. Because they have no ZIP code either, each one takes the
 *     city, state and ZIP of a complete row in the metro area that is not
 *     otherwise used.
 *   - About a third of the patients get a middle name, which the source
 *     lacks; inquiries never do, as an inquiry form does not ask for one.
 *     It is drawn from the US Social Security Administration's
 *     baby names (CC0) for the patient's birth year, matching the gender that
 *     the patient's first name was most often given to.
 *   - Every patient is a believable child. Junk inquiries ("Test Test", ZIP
 *     00000) are not part of the roster; they are messy inputs that the API
 *     tests send (test/messy-inputs.json).
 *   - Each patient gets an "added N days ago" offset, applied when the
 *     database is seeded, so the list always shows recent activity.
 *
 * The output is deterministic: the same input files always give the same JSON.
 *
 * Usage (neither CSV is kept in the repository; see the README):
 *   npm run generate-seed -w server -- \
 *     --patients path/to/patients.csv --names path/to/NationalNames.csv
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import {
  calculateAge,
  formatFullName,
  patientInputSchema,
  type PatientInput,
  type PatientStatus,
} from "@patient-records/shared";
import { lookUpZipCode } from "../src/zipCodes/zipCodeLookup.js";

const REFERENCE_DATE = "2026-12-15";
const MAX_AGE = 16;
const RANDOM_SEED = 20261215;

/** The cities of the source that lie in the Los Angeles-Long Beach-Anaheim metro area. */
const METRO_AREA = {
  name: "Los Angeles-Long Beach-Anaheim, CA",
  state: "CA",
  cities: ["Los Angeles", "Long Beach", "Anaheim"],
};

/** How many patients of each status to sample: most are receiving care. */
const STATUS_COUNTS: Record<PatientStatus, number> = {
  Active: 36,
  Onboarding: 8,
  Inquiry: 8,
  Churned: 8,
};

/** When each status was "added", in days before seeding: newer stages were added more recently. */
const ADDED_DAYS_AGO: Record<PatientStatus, [min: number, max: number]> = {
  Inquiry: [0, 13],
  Onboarding: [5, 27],
  Active: [14, 70],
  Churned: [35, 84],
};

/** Entered during office hours, 8:00 to 18:00. */
const OFFICE_MINUTES: [min: number, max: number] = [8 * 60, 18 * 60];

const MIDDLE_NAME_RATE = 0.45;
/** The names file covers births up to 2014. */
const LAST_NAMES_YEAR = 2014;
const TOP_NAMES_PER_YEAR = 200;

// ---------------------------------------------------------------------------

/** mulberry32: a small seeded generator, so the output is reproducible. */
function createRandom(seed: number) {
  let state = seed >>> 0;
  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  return {
    int: (min: number, max: number) => min + Math.floor(next() * (max - min + 1)),
    chance: (probability: number) => next() < probability,
    /** Removes and returns a random item, so nothing is picked twice. */
    take<T>(items: T[]): T {
      if (items.length === 0) throw new Error("Ran out of rows to sample.");
      return items.splice(Math.floor(next() * items.length), 1)[0]!;
    },
    weighted<T>(items: readonly (readonly [T, number])[]): T {
      const total = items.reduce((sum, [, weight]) => sum + weight, 0);
      let threshold = next() * total;
      for (const [item, weight] of items) {
        threshold -= weight;
        if (threshold < 0) return item;
      }
      return items[items.length - 1]![0];
    },
  };
}

type Random = ReturnType<typeof createRandom>;

/** Both files were checked to contain no quoted fields, so a plain split is enough. */
function readCsv(file: string): Record<string, string>[] {
  const [headerLine, ...lines] = fs.readFileSync(file, "utf8").trim().split(/\r?\n/);
  const headers = headerLine!.split(",");
  return lines.map((line) => {
    const cells = line.split(",");
    if (cells.length !== headers.length) throw new Error(`Unexpected row in ${file}: ${line}`);
    return Object.fromEntries(headers.map((header, index) => [header, cells[index]!]));
  });
}

interface SourceRow {
  firstName: string;
  lastName: string;
  dateOfBirth: string;
  street: string;
  city: string;
  state: string;
  zip: string;
}

/** Reads only the seven columns the app uses. */
function readPatients(file: string): SourceRow[] {
  return readCsv(file).map((row) => {
    // "14-05-1940" is 14 May 1940: day first.
    const [day, month, year] = row.dob!.split("-");
    return {
      firstName: row.first_name!.trim(),
      lastName: row.last_name!.trim(),
      dateOfBirth: `${year}-${month}-${day}`,
      street: row.address!.trim(),
      city: row.city!.trim(),
      state: row.state!.trim(),
      zip: row.zip!.trim(),
    };
  });
}

/** Baby names: the most popular per birth year and gender, and how often each name was given. */
function readNames(file: string) {
  const top = new Map<string, [string, number][]>();
  const counts = new Map<string, number>();

  for (const row of readCsv(file)) {
    const count = Number(row.Count);
    counts.set(`${row.Year}|${row.Gender}|${row.Name}`, count);
    const key = `${row.Year}|${row.Gender}`;
    const list = top.get(key) ?? [];
    list.push([row.Name!, count]);
    top.set(key, list);
  }
  for (const [key, list] of top) {
    top.set(key, list.sort((a, b) => b[1] - a[1]).slice(0, TOP_NAMES_PER_YEAR));
  }

  return {
    top: (year: number, gender: "F" | "M") => top.get(`${year}|${gender}`) ?? [],
    count: (year: number, gender: "F" | "M", name: string) =>
      counts.get(`${year}|${gender}|${name}`) ?? 0,
  };
}

type Names = ReturnType<typeof readNames>;

function pickMiddleName(random: Random, names: Names, row: SourceRow): string | null {
  const year = Math.min(Number(row.dateOfBirth.slice(0, 4)), LAST_NAMES_YEAR);
  const female = names.count(year, "F", row.firstName);
  const male = names.count(year, "M", row.firstName);
  if (female === 0 && male === 0) return null;

  const options = names
    .top(year, female >= male ? "F" : "M")
    .filter(([name]) => name !== row.firstName);
  return options.length > 0 ? random.weighted(options) : null;
}

/** True when the app's ZIP lookup gives this city and state for this ZIP code. */
function agreesWithZipLookup(place: { city: string; state: string; zip: string }): boolean {
  const match = lookUpZipCode(place.zip);
  return match !== null && match.city === place.city && match.state === place.state;
}

/** "403 Rodriguez Greens Apt. 137" becomes ["403 Rodriguez Greens", "Apt. 137"]. */
function splitStreet(street: string): [line1: string, line2: string | null] {
  const match = /^(.*?)\s+((?:Apt\.|Suite)\s+\S+)$/.exec(street);
  return match ? [match[1]!, match[2]!] : [street, null];
}

// ---------------------------------------------------------------------------

interface SeedEntry {
  patient: PatientInput;
  addedDaysAgo: number;
  addedMinutesIntoDay: number;
}

/** The source rows a patient can be built from. */
interface SourcePools {
  /** Everyone young enough, with or without an address. */
  children: SourceRow[];
  /** Children with a full address in the metro area. */
  complete: SourceRow[];
  withoutAddress: SourceRow[];
}

function readPools(file: string): SourcePools {
  const children = readPatients(file).filter((row) => {
    const age = calculateAge(row.dateOfBirth, REFERENCE_DATE);
    return age !== null && age <= MAX_AGE;
  });

  const inMetro = children.filter(
    (row) => row.street && row.state === METRO_AREA.state && METRO_AREA.cities.includes(row.city),
  );
  const complete = inMetro.filter(agreesWithZipLookup);
  if (complete.length !== inMetro.length) {
    throw new Error(`${inMetro.length - complete.length} metro rows disagree with the ZIP lookup.`);
  }
  const withoutAddress = children.filter((row) => !row.street && !row.city && !row.zip);

  return { children, complete, withoutAddress };
}

/** Builds one unchecked patient of each status from rows that no other patient uses. */
function createBuilders(random: Random, names: Names, pools: SourcePools) {
  const complete = [...pools.complete];
  const withoutAddress = [...pools.withoutAddress];

  const middleName = (row: SourceRow) =>
    random.chance(MIDDLE_NAME_RATE) ? pickMiddleName(random, names, row) : null;

  const completePatient = (status: PatientStatus) => {
    const row = random.take(complete);
    const [line1, line2] = splitStreet(row.street);
    return {
      firstName: row.firstName,
      middleName: middleName(row),
      lastName: row.lastName,
      dateOfBirth: row.dateOfBirth,
      status,
      address: { line1, line2, city: row.city, state: row.state, postalCode: row.zip },
    };
  };

  return {
    Active: () => completePatient("Active"),
    Churned: () => completePatient("Churned"),
    Onboarding: () => {
      const row = random.take(withoutAddress);
      const place = random.take(complete);
      return {
        firstName: row.firstName,
        middleName: middleName(row),
        lastName: row.lastName,
        dateOfBirth: row.dateOfBirth,
        status: "Onboarding",
        // Partial: the family has said where they live, but not the street yet.
        address: { city: place.city, state: place.state, postalCode: place.zip },
      };
    },
    Inquiry: () => {
      const row = random.take(withoutAddress);
      const place = random.take(complete);
      // What an inquiry form collects about the child: a name, and the family's ZIP code.
      return {
        firstName: row.firstName,
        lastName: row.lastName,
        status: "Inquiry",
        address: { postalCode: place.zip },
      };
    },
  } satisfies Record<PatientStatus, () => unknown>;
}

/** Samples every patient. Candidates that fail the app's validation or repeat a name are skipped. */
function sampleEntries(random: Random, names: Names, pools: SourcePools) {
  const builders = createBuilders(random, names, pools);
  const entries: SeedEntry[] = [];
  const usedNames = new Set<string>();
  let skipped = 0;

  const nextPatient = (status: PatientStatus): PatientInput => {
    for (;;) {
      const result = patientInputSchema.safeParse(builders[status]());
      if (result.success && !usedNames.has(formatFullName(result.data))) return result.data;
      skipped += 1;
    }
  };

  // The order matters: it decides which random numbers, and so which rows, each patient gets.
  for (const status of ["Active", "Churned", "Onboarding", "Inquiry"] as const) {
    for (let i = 0; i < STATUS_COUNTS[status]; i++) {
      const patient = nextPatient(status);
      usedNames.add(formatFullName(patient));
      entries.push({
        patient,
        addedDaysAgo: random.int(...ADDED_DAYS_AGO[status]),
        addedMinutesIntoDay: random.int(...OFFICE_MINUTES),
      });
    }
  }
  return { entries, skipped };
}

/** The rule this file promises: any city and state shown agree with the ZIP code. */
function checkPlaces(entries: SeedEntry[]) {
  for (const { patient } of entries) {
    const { city, state, postalCode } = patient.address;
    if (
      (city || state) &&
      !agreesWithZipLookup({ city: city ?? "", state: state ?? "", zip: postalCode ?? "" })
    ) {
      throw new Error(
        `${formatFullName(patient)}: ${city}, ${state} does not match ZIP ${postalCode}.`,
      );
    }
  }
}

/** Writes `src/seed/patients.json` and returns its path. */
function writeSeedFile(entries: SeedEntry[]): string {
  const output = {
    notice:
      "Fictional data. Generated by scripts/generate-seed.ts; do not edit by hand. No record describes a real person.",
    sources: [
      `Names, dates of birth and addresses: patients.csv from the Kaggle dataset 'CA Hospital Dataset - Q1 2025' by Rajkumar K P (https://www.kaggle.com/datasets/rajkumarpadmanabhan/ca-hospital-dataset-q1-2025). Synthetic. License: CC0: Public Domain, checked on 2026-12-15. Addresses limited to the ${METRO_AREA.name} metro area.`,
      "Middle names: US Social Security Administration baby names, via the Kaggle dataset 'US Baby Names' (CC0: Public Domain).",
      "Statuses, staged gaps and the 'added' dates: assigned by the generator.",
    ],
    referenceDate: REFERENCE_DATE,
    patients: entries,
  };

  const outputFile = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "../src/seed/patients.json",
  );
  fs.writeFileSync(outputFile, `${JSON.stringify(output, null, 2)}\n`);
  return outputFile;
}

function main() {
  const { values } = parseArgs({
    options: { patients: { type: "string" }, names: { type: "string" } },
  });
  if (!values.patients || !values.names) {
    console.error("Usage: generate-seed --patients <patients.csv> --names <NationalNames.csv>");
    process.exit(1);
  }

  const names = readNames(values.names);
  const pools = readPools(values.patients);
  const { entries, skipped } = sampleEntries(createRandom(RANDOM_SEED), names, pools);
  checkPlaces(entries);
  const outputFile = writeSeedFile(entries);

  console.log(
    `Wrote ${entries.length} fictional patients to ${outputFile}. ` +
      `Source: ${pools.children.length} children aged ${MAX_AGE} or under, ` +
      `${pools.complete.length} with a full address in ${METRO_AREA.name}, ` +
      `${pools.withoutAddress.length} without an address. ` +
      `Skipped ${skipped} candidates that failed validation or repeated a name.`,
  );
}

main();
