# Patient Records

A web app for a provider to enter and view demo patient information: first, middle and last name,
date of birth, status (Inquiry, Onboarding, Active, Churned) and address. A React frontend talks to
a REST API, and the API stores the data in PostgreSQL. Every patient in the app is fictional, and
must stay so until the app is HIPAA compliant.

I designed it around one small US practice offering ABA (autism care), where an inquiry often arrives
before the family has shared a complete record. That shaped the staged intake, the status rules, the
US address format and the fictional roster. The scope is one practice, one shared patient list and
one provider who can do everything, with no sign-in (authentication is out of scope).

![Patient list](docs/screenshots/patient-list.png)

|                                                                        |                                                               |
| ---------------------------------------------------------------------- | ------------------------------------------------------------- |
| ![Adding a patient](docs/screenshots/add-patient.png)                  | ![An inquiry](docs/screenshots/inquiry-detail.png)            |
| A name is enough to save. City and state fill in from the ZIP code.    | An inquiry lists what it still needs before it can be Active. |
| ![Editing an onboarding patient](docs/screenshots/edit-onboarding.png) | ![An active patient](docs/screenshots/patient-detail.png)     |
| The form says why Active is not available yet.                         | A kept record has no Delete and says how to close it.         |

More: [quick status change](docs/screenshots/quick-status.png),
[validation](docs/screenshots/validation.png),
[duplicate warning](docs/screenshots/duplicate-warning.png), and
[every flow step by step, with a screenshot of each](docs/testing.md#what-a-provider-does-step-by-step).

## Quick start

Use **Node.js 26** with Docker for the quickest setup. Check your version with `node -v`. The
supported versions are Node.js 22.x from 22.22.2, 24.x from 24.15.0, or 26 and later, with the npm
that comes with each.

```bash
docker compose up -d   # start PostgreSQL on port 5432
npm install
npm run dev            # API on :3001, web app on http://localhost:5173
```

Open <http://localhost:5173>. There is no separate step to create the data: the first `npm run dev`
on a new database creates the tables and loads 60 fictional patients, and says so in the terminal
(`New database: added 60 fictional patients.`).

**Where the data comes from.** The 60 patients are in
[`server/src/seed/patients.json`](server/src/seed/patients.json), which is committed, so nothing is
downloaded. Their names, dates of birth and addresses are sampled from a public synthetic dataset,
[CA Hospital Dataset - Q1 2025](https://www.kaggle.com/datasets/rajkumarpadmanabhan/ca-hospital-dataset-q1-2025)
on Kaggle (CC0), and arranged into 8 inquiries, 8 onboarding, 36 active and 8 churned patients. No
real person's record is in the app. [docs/fictional-data.md](docs/fictional-data.md) has the details.

If the list is empty, the database already had its tables from an earlier run and is left as it was.
Load the patients, or start over at any time, with:

```bash
npm run seed           # empties the development database and loads the 60 fictional patients
```

No Docker? Copy [`.env.example`](.env.example) to `.env` and point `DATABASE_URL_DEV` at any
PostgreSQL 13+ server. The other settings are explained in that file.

| Command            | What it does                                                                  |
| ------------------ | ----------------------------------------------------------------------------- |
| `npm run dev`      | Starts the API and the web app, both reloading on change.                     |
| `npm test`         | Runs the unit, component and integration tests. PostgreSQL must be running.   |
| `npm run check`    | Type check, lint, format check, architecture rules, then tests with coverage. |
| `npm run e2e`      | Builds the app and tests it end to end in Chrome.                             |
| `npm run e2e:docs` | The same, and rewrites the walkthrough and every screenshot in `docs/`.       |
| `npm run seed`     | Empties the development database and reloads the 60 fictional patients.       |
| `npm start`        | Builds the web app and serves it with the API on port 3001.                   |

## What a provider can do

- See all patients in a table, with search by name, a filter by status with counts, sorting and
  paging. A record that is not complete says what it is missing.
- Add a patient with only a first and last name, and fill in the rest as the family shares it. A ZIP
  code fills in the city and state.
- Be warned about a possible duplicate (same name and date of birth) before saving.
- Open one patient, edit them, or change only the status from their page.
- Delete a junk inquiry, after a confirmation.
- Go back to the list as they left it, and be asked before leaving a form with unsaved changes.

Each of these is described in [docs/features.md](docs/features.md).

## Product decisions

A family's first inquiry brings little more than a name and a ZIP code, the rest of the record
arrives in stages, and some inquiries are junk. The status rules below follow from that. They live
in one file, [`shared/src/statusRules.ts`](shared/src/statusRules.ts), which the API enforces and
the web app uses to explain them, so the two cannot disagree.

**A record can be saved with just a name, but Active needs the full picture.** Only a first and last
name are required. Moving a patient to Active needs a date of birth and a street, city, state and
ZIP, because a patient receiving care must be identifiable and reachable. The form, the list and the
patient page all say which fields are still missing, and Active stays unavailable until they are
filled in.

**Statuses move one step at a time.** Every move between neighbouring statuses can be made and
undone. The four moves that skip Onboarding to or from Inquiry are refused.

```mermaid
stateDiagram-v2
    direction LR
    [*] --> Inquiry: family makes contact
    Inquiry --> Onboarding: family commits to start
    Onboarding --> Inquiry: undo
    Onboarding --> Active: first session, full record
    Active --> Onboarding: undo
    Active --> Churned: care ends
    Onboarding --> Churned: leaves before care starts
    Churned --> Onboarding: family returns
    Churned --> Active: undo
    Inquiry --> [*]: deleted if never Active
```

Forward moves follow a family through care, and undo moves let a provider correct a misclick.
Churned means the family started and left, so an inquiry that goes nowhere is deleted, not churned.
A new patient may be entered in any status, because the provider may be adding someone who is
already in care. This table is my assumption about how a practice works, and the first thing I would
confirm with a provider.

**A junk inquiry can be deleted; the record of a patient who received care cannot.** Only an Inquiry
who has never been Active can be deleted. Anyone else is closed by changing the status to Churned.
The app remembers that a patient has been Active even if the status is later moved back, so undoing
a status never makes a treated patient deletable.

**Two edits of the same patient are merged.** A form that was opened first and saved last would
otherwise undo the other change without a word. Changes to different fields are saved together. The
provider is asked only when both edits changed the same field, or when together they would break a
status rule, such as one clearing the date of birth while the other makes the patient Active.

**A duplicate is a warning, never a block.** The form warns about a patient with the same name and
date of birth and links to the existing record, but two patients can share both, so the provider can
always save.

**Validation checks format, not truth.** A ZIP code must look like one and a state must be a real
one, but `00000` passes. Catching a made-up address needs a verification service.

**Parent contact details are out of scope.** For a child they are how a practice reaches the family,
and the first thing a real version would add. The brief lists the patient's own fields, so this
version stays with those.

The reasoning behind each of these, and the engineering choices, are in
[docs/decisions.md](docs/decisions.md).

## Architecture

```
shared/   Validation schema, status rules, types and helpers used by both sides (Zod)
server/   REST API (Express, TypeScript) and PostgreSQL access (node-postgres)
client/   Single-page app (React, TypeScript, Vite, Mantine, TanStack Query)
e2e/      End-to-end tests (Playwright)
```

`shared`, `server` and `client` are npm workspaces, so one `npm install` covers everything.

A patient request passes through three layers on the server. **Routes** own HTTP: they call the
service and turn its named result into a status code. The **service** owns the business decisions:
it validates input and applies the shared rules. The **repository** owns persistence: all SQL, and
no rules. A rule that depends on the stored record runs inside the repository's transaction with the
row locked, as a function the service passes in. `npm run check` fails if an import breaks this
direction or if SQL appears outside the repository layer.

The client keeps server data in TanStack Query, and the only other state is the form and the URL.
The form validates with the same schema the API enforces.

- [API reference](docs/api.md): nine endpoints, the request and response shapes, and the errors.
- [Data model](docs/data-model.md): two tables, one enum, four migrations.
- [Decisions](docs/decisions.md): why PostgreSQL, why no ORM, security, accessibility and the rest.

## Testing

| What                         | Count | Command       |
| ---------------------------- | ----- | ------------- |
| Shared rules and validation  | 81    | `npm test`    |
| API, service and database    | 189   | `npm test`    |
| Web app components and pages | 113   | `npm test`    |
| End-to-end flows in Chrome   | 13    | `npm run e2e` |

Line coverage is about 97% in `shared`, 91% in `server` and 98% in `client`. The server tests run
against a real PostgreSQL test database, and 30 messy inputs (missing, malformed and corrupted
requests) are each checked as stored or refused.

The thirteen end-to-end tests are also the walkthrough. [docs/testing.md](docs/testing.md) says what
each group of tests covers, and its [step-by-step section](docs/testing.md#what-a-provider-does-step-by-step) is
generated from a passing run, with a screenshot of every step.

## Assumptions and limitations

**Assumptions**

- **No authentication or authorization.** There is no sign-in, so anyone who can open the app can
  see and change every patient. The app assumes one practice, one shared patient list and one
  provider who can do everything, with no multi-tenancy and no link between a provider and their
  own patients. Sign-in is left out until the practice's roles are known, because guessing them
  would build the wrong permissions; see [docs/decisions.md](docs/decisions.md#engineering).
- Patients are in the US: the address is street, city, state and ZIP.
- Patients are usually children, and the demo roster is pediatric. The app does not impose an age
  limit, so a teenager or an adult can be entered.
- The provider works at a desk. The form adapts to a phone, but the list scrolls sideways below
  tablet width.
- Fictional data only. The roster is sampled from a public synthetic dataset; see
  [docs/fictional-data.md](docs/fictional-data.md).

**Known limits**

- Not HIPAA compliant, so it must not hold real patient data. There is no sign-in, audit log or
  encryption at rest.
- A patient marked Active by mistake can no longer be deleted, even after the status is undone. The
  app records that a patient has been Active, but not the full status history.
- A quick status change is last write wins on the status. It is checked against the stored record,
  so it cannot break a rule, but it does not know which status the provider was looking at.
- Two patients with the same name and date of birth can only be told apart in the list by their
  location and the date they were added. A readable patient number would fix that.
- Search matches parts of a name in any case, but it does not correct spelling: `Olvia` does not find
  Olivia.
- The duplicate warning matches exact names, so a nickname or a typo is not caught, and a record
  without a date of birth is not checked.
- The search term is kept in the URL so that Back and bookmarks work. With real patient data that
  would be revisited.
- A name typed all in capitals is capitalized (`MCDONALD` becomes `Mcdonald`). Typing it in mixed
  case keeps it as typed.

**With more time**

- Parent or guardian contact details, the first thing a practice needs to reach a family.
- Authentication: sign-in with roles and an audit log. Status history.
- A card layout for the list on phones, and a CI workflow running `npm run check` and `npm run e2e`.
- Address verification, which would also catch a made-up ZIP code.

## Tools

- **Stack:** TypeScript throughout. React, Vite, Mantine and TanStack Query on the client; Express,
  node-postgres and PostgreSQL 16 on the server; Zod for the validation both sides share.
- **Quality:** Vitest, Testing Library and Playwright for tests; ESLint, Prettier and
  dependency-cruiser for the checks in `npm run check`.
- **AI:** I used Claude as a coding assistant and as a second reviewer. I set the scope and the
  product rules, decided what to keep and cut, and reviewed the code and the tests.

## License

Copyright (c) 2026 Annetta Zheng. All rights reserved. The code is free to use for personal study,
research and other non-commercial purposes; commercial use needs my written permission. See
[LICENSE](LICENSE). The fictional patients come from a CC0 dataset; see
[docs/fictional-data.md](docs/fictional-data.md).
