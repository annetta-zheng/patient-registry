# Fictional data

Back to the [README](../README.md).

Every patient in the app is fictional. When `npm run dev` or `npm start` creates the tables in a new
database, it adds 60 fictional patients. A production database set with `DATABASE_URL_PROD` or
`DATABASE_URL` is left empty, unless `SEED_DEMO_DATA=true`. A database that was emptied later stays
empty after a restart.

The patients are in [`patients.json`](../server/src/seed/patients.json), built by
[`generate-seed.ts`](../server/scripts/generate-seed.ts). Only that file, the script and the
hand-written [`messy-inputs.json`](../server/test/messy-inputs.json) are committed.

## The roster

- **Source.** Names, dates of birth and addresses are sampled from `patients.csv` in the Kaggle
  dataset
  [CA Hospital Dataset - Q1 2025](https://www.kaggle.com/datasets/rajkumarpadmanabhan/ca-hospital-dataset-q1-2025)
  by Rajkumar K P, which its author describes as synthetic and publishes under **CC0: Public
  Domain** (checked on 2026-12-15), so a sample may be redistributed. The 9 MB file itself is not in
  the repository. Only `first_name`, `last_name`, `dob`, `address`, `city`, `state` and `zip` are
  read. The other columns are ignored; some are incoherent, such as married four-year-olds.
- **A pediatric roster.** 60 patients are sampled, deterministically, from rows whose `dob` (day
  first, `DD-MM-YYYY`) makes them 16 or younger on 2026-12-15. Ages in the file run from 4 to 90.
  This is a choice for the demo data only: the app itself has no age limit.
- **One metro area.** Every patient lives in Los Angeles, Long Beach or Anaheim, as the families of
  one practice would, and every city and state agree with the ZIP code according to the app's own
  ZIP lookup. The generator stops if one does not, and a test checks it. (The source does not always
  agree: Portland rows carry 97035, which is Lake Oswego.)
- **Staged records.** 36 are Active and 8 Churned, all complete. 8 are Onboarding, with a date of
  birth, city, state and ZIP but no street yet, and 8 are Inquiry, with only a name and ZIP code.
  Those 16 come from the source rows with no address (about one in ten). As those rows have no ZIP
  code either, each takes the city, state and ZIP of an unused complete row in the same area. Any of
  the 8 inquiries can be deleted, which shows the delete path. The Active and Churned patients are
  marked as having been Active, by the same rule as a patient added through the API.
- **Middle names.** The source has none, so about a third of patients get one, drawn from the US
  Social Security Administration's baby names (CC0, via the Kaggle dataset "US Baby Names") for
  their birth year and the gender their first name was most often given to. Inquiries get none, as
  an inquiry form does not ask.
- **Added dates.** Each patient is "added" a number of days before seeding, newer stages more
  recently, so the list always shows recent activity.

## Messy inputs

[`messy-inputs.json`](../server/test/messy-inputs.json) holds 30 requests a practice could receive,
each with the outcome the API must give. The tests send every one on top of the roster; none of them
is in the roster. Like the roster, they use children's dates of birth and Los Angeles-area addresses
that agree with the ZIP lookup.

- **Missing (5):** saved, and reported as incomplete.
- **Repaired (5):** saved after trimming and collapsing spaces, capitalizing a name typed in one
  case and upper-casing the state.
- **Unusual but valid (8):** saved exactly as sent, such as D'Angelo, José Nguyễn, ZIP+4, markup or
  SQL in a name, a leap day, a second patient with the same name and date of birth (the duplicate
  check warns, and the save goes through), and two junk inquiries ("Test Test", ZIP 00000, and
  "Asdf Qwerty", ZIP 12345) that pass because validation checks format only, and that the test then
  deletes.
- **Rejected (9):** 400 with a message on the field that is wrong; nothing is stored.
- **Corrupted (3):** 400 in the shared error format, never a 500; nothing is stored. A hidden
  character such as NUL is refused on its field.

## Resetting and regenerating

`npm run seed` deletes every patient and reloads the roster, so it only runs on the development
database. It refuses when `NODE_ENV` is `production`, when `DATABASE_URL` is set, or when
`DATABASE_URL_DEV` and `DATABASE_URL_PROD` name the same database. The tests empty their database
too, so they refuse one that is the development or production database, or whose name does not
contain "test". These checks compare addresses, so they cannot tell that two host names lead to the
same server.

To regenerate the roster, download both CSV files and run:

```bash
npm run generate-seed -w server -- \
  --patients path/to/patients.csv --names path/to/NationalNames.csv
```
