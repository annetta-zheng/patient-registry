# Data model

Back to the [README](../README.md).

Two tables and one enum type, created by plain SQL files in
[`server/migrations`](../server/migrations) that are applied once each at startup.

| Table       | Columns                                                                                                                                                                  |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `patients`  | `id` uuid, `first_name`, `middle_name` (nullable), `last_name`, `date_of_birth` date (nullable), `status` enum, `version` integer, `has_been_active` boolean, timestamps |
| `addresses` | `id` uuid, `patient_id` (foreign key, unique, deleted with the patient), `line1`, `line2`, `city`, `state`, `postal_code` (each nullable), timestamps                    |

- `patient_status` is a PostgreSQL enum: `Inquiry`, `Onboarding`, `Active`, `Churned`. Its declared
  order is the patient journey, which is also how the list sorts by status.
- A patient with no address at all has no `addresses` row, and a `CHECK` refuses an address row with
  nothing in it. The brief says "address", singular, so a unique constraint allows one per patient.
- `version` starts at 1 and goes up by one with every change to the patient or their address. An
  edit sends the version it started from, so a save based on an old one can be refused.
- `has_been_active` becomes true when a patient is Active and is never cleared. It is what stops the
  record of a patient who received care from being deleted after the status is moved back. A record
  first entered as Churned is marked too, because by default a churned patient was once Active.
- The database refuses bad values itself: `NOT NULL` names, length limits, a two-letter state, a ZIP
  code of five digits or ZIP+4, and a date of birth no earlier than 1900. Tests insert bad rows
  directly to prove these hold.

## Migrations

| File                                                                                                  | What it does                                        |
| ----------------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| [`001_create_patients_and_addresses.sql`](../server/migrations/001_create_patients_and_addresses.sql) | The two tables and the status enum.                 |
| [`002_allow_staged_records.sql`](../server/migrations/002_allow_staged_records.sql)                   | Makes everything but the names optional.            |
| [`003_add_patient_version.sql`](../server/migrations/003_add_patient_version.sql)                     | Adds the version counter.                           |
| [`004_remember_active_patients.sql`](../server/migrations/004_remember_active_patients.sql)           | Adds `has_been_active` and marks existing patients. |

## What is a rule and what is a constraint

The database guarantees the shape of each value. Which status needs which fields, which status can
follow which, and who can be deleted are product rules, so they live in code
([`shared/src/statusRules.ts`](../shared/src/statusRules.ts)) and not in the database. They are
expected to change, and a code change with tests is cheaper than a constraint migration.

## Adding a status

It takes four edits in the app: `status.ts`, `statusRules.ts`, `StatusBadge.tsx` and one migration.
The compiler catches a missed one in the first three, and a test that compares the enum with the
shared list catches a missed migration. The seed generator, the README's diagram and some test data
also list the statuses, and are caught the same way.
