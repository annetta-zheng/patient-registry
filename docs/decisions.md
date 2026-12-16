# Decisions

Back to the [README](../README.md), which states each product decision and has the status diagram.
This page has the reasoning behind them and the engineering choices.

## Product

**The Active rule is one function.** `getMissingFields` in
[`shared/src/statusRules.ts`](../shared/src/statusRules.ts) says what a status needs. `POST` and
`PUT` run it through the shared validation schema. `PATCH` runs it on the stored record with the row
locked, then writes the status alone, so it neither overwrites nor misses an edit made at the same
moment. An incomplete Active always comes back with the same per-field errors, and the web app uses
the same function to disable Active and say what is missing, on the list, the patient page, the edit
form and the quick status change.

**The status moves are one table.** It is in the same file, and a test fails if the README's diagram
and the table disagree. `PUT` and `PATCH` check the table against the stored status with the row
locked, and the status pickers list only what it allows. Keeping the same status is not a move, so
the edit form can always save other fields. A returning family goes back to Onboarding, because
insurance normally has to be re-checked before care starts again. The arrow from Churned to Active
is only for undoing a misclick, but the app cannot tell an undo from a real move.

**Why an inquiry cannot be marked Churned.** Churned means the family started and left. A family
that leaves during onboarding is also Churned, because there is no other closed status. An inquiry
that goes nowhere is deleted. A practice that wants to count lost inquiries would need a fifth
status, and I would ask before adding one.

**The delete rule is one function too.** `decideDelete` returns whether a patient may be deleted and,
when not, the reason. The service runs it on the stored record with the row locked, so a status
change cannot slip in before the delete. It sends the reason with its `409`, and the patient page
shows the same words where the Delete button would be. The app sets `hasBeenActive` when a patient
becomes Active and never clears it, which is why moving an Active patient back to Inquiry does not
make them deletable. A patient who went from Inquiry to Onboarding and back never received care, so
they can still be deleted.

**Two edits of the same patient are merged, the way git does it.** With one provider, the second
edit is usually their own, with the patient open in two tabs or on two devices. Once a practice adds
more users, it could also be a colleague's. Either way, a form that was opened first and saved last
would quietly undo the other change. There is no sign-in, so the app cannot tell whose edit it was,
and its messages do not guess.

The edit form sends the `version` it was opened with. If the patient has changed since, `PUT` writes
nothing and returns `409`, with the check and the write under one row lock. The version is a counter
and not a time, so it cannot repeat or run backwards. The web app then compares both edits with the
version they started from ([`mergeEdits.ts`](../client/src/mergeEdits.ts)). Changes to different
fields are saved together without asking. When both changed the same field, or the two edits
together would break a status rule, the provider chooses between what they entered and what is
already saved. Nothing is chosen in advance, and going back keeps the form as typed. The address
counts as one field.

**A quick status change is last write wins.** It writes only the status, and it is checked against
the stored record under the same lock, so it cannot break a rule or undo an edit to another field.
It does not know which status the provider was looking at, so if two tabs change the status one
after the other, the second one stands. Sending the status the provider saw, and asking again when
it has changed, is the next step.

**Validation checks format, not truth.** A ZIP code must look like `12345` or `12345-6789` and a
state must be one of the 50 states or DC, but `00000` passes. Catching a made-up ZIP code would need
an address verification service.

**Names are tidied, carefully.** A name typed all in one case is capitalized, and anything in mixed
case is kept. The cost is that a name typed all in capitals cannot be kept that way: `MCDONALD`
becomes `Mcdonald` and `III` becomes `Iii`. Typing it in mixed case keeps it.

**Parent contact details are the first thing a real version would add.** For a child, the parent's
name, phone and email are what the practice uses to reach the family. For an adult patient it is the
patient themselves, so the field would be a contact person with a relationship. They are out of
scope here, along with sign-in and status history, because the brief lists the patient's own fields.

## Engineering

**PostgreSQL, a relational database.** Transactions and row locks keep two edits of the same patient
from overwriting each other, and native enum, date and UUID types let the database refuse bad values
itself. It is also what many teams run in production, and one server has far more capacity than a
practice needs. Docker Compose makes it one command.

**Three layers on the server.** Routes own HTTP, the service owns the business decisions and the
repository owns SQL. The service answers with a named result such as `deleted`, `not-found` or
`not-deletable`, and a refusal is a value and not an exception, so the route has to handle every
outcome. Emptying and refilling the table is only in `seed/seedRepository.ts`, which no request can
reach. `app.ts` builds the Express app without starting it, so tests drive it in memory.

**Date of birth is a date, never a moment in time.** It is a `DATE` column, a `YYYY-MM-DD` string in
the API and a string in the form. It is never passed through a JavaScript `Date` in a way that
applies a time zone, which is the bug that moves birthdays back a day west of Greenwich. Two places
needed care: node-postgres parses `DATE` into a local-midnight `Date` by default, so
[`db/pool.ts`](../server/src/db/pool.ts) returns the raw text instead, and all date maths is in
[`shared/src/dates.ts`](../shared/src/dates.ts). "Not in the future" compares against today's date
where the code runs, so a browser and a server in different time zones can disagree about today
for a few hours.

**One validation schema, and the server never trusts the browser.**
[`shared/src/patient.ts`](../shared/src/patient.ts) is used by the form for instant feedback and by
the API as the authority on every write, so the two cannot drift. The database adds its own
constraints as a last line of defence; see [data-model.md](data-model.md).

**Addresses are structured and US-only, in their own table.** Street, unit, city, state and ZIP are
separate fields. Dropping the unique constraint and adding a `kind` column is all it takes to
support home and billing addresses later. The API hides the two tables and returns the address
nested in the patient.

**Address autofill does not send patient data anywhere.** The ZIP code lookup uses a dataset bundled
with the server ([`zipcodes`](https://www.npmjs.com/package/zipcodes)). A street-level autocomplete
service would be nicer to use, but it means sending what providers type about patients to a third
party, which is a privacy and contract decision and not a default. Browser autofill is turned off on
the form, because it would fill in the provider's own name and address.

**Authentication is out of scope until the roles are clear.** There is no sign-in and no
authorization: every request is trusted. Adding them depends on a question to settle with the
practice first: who uses the app, and what may each role see and change? An owner, a clinician and a
front-desk clerk would likely need different access, for example to change a status or delete an
inquiry. Guessing those roles would build the wrong permissions. The current assumption is one user,
a single licensed provider, who can do everything. The app assumes this and does not check it. The
brief says "providers"; with several of them, the same question decides whether they share one
patient list or each see their own.

**Security: fictional data only, and no claim of HIPAA compliance.** This demo has no sign-in, audit
log or encryption at rest, all of which real patient data would require, and `npm start` serves
plain HTTP. Compliance also takes more than code, such as a risk assessment, staff policies and a
business associate agreement with each vendor that handles patient data. What the app does do:
parameterised SQL everywhere, a fixed allow-list for sort columns, length limits on every field, a
10 kB request limit, errors that never leak internals, and one origin for the web app and API (so no
CORS headers are sent at all). The database password in `docker-compose.yml` is for a local demo
database only.

**Accessibility was checked, not assumed.** Every input has a visible label. Errors appear beside
their field, are linked to it for screen readers, and are summarised in an alert, and focus moves to
the first invalid field. Status is always written out with its own icon, so it never depends on
colour. Why a status is unavailable is written under the picker and does not depend on hovering.
Everything works from the keyboard, there is a skip link, each dialog starts on the safe choice, and
focus moves to the new page on navigation. An automated axe scan (WCAG 2.1 A and AA plus best
practices) of the list, detail, form, validation, empty and dialog states reports no violations.
Getting there meant darkening some of Mantine's default text colours (in
[`theme.ts`](../client/src/theme.ts), and the orange and red used for missing details and Delete). I
did not test with a real screen reader.

**Desktop first.** A provider enters records at a desk. The form folds into one column on a phone,
but the list is a table that scrolls sideways below tablet width. A card layout is the next step.

**A page that fails does not take the app with it.** It shows a message with a retry inside an error
boundary, and the header stays usable.

## Smaller choices

- **SQL by hand, no ORM.** Two tables do not need one, and the queries stay visible to a reviewer.
  All SQL for patient requests is in one file, `patientRepository.ts`.
- **Mantine**, for accessible inputs, a date input and table primitives, so the time went into the
  provider's workflow and not into CSS.
- **Middle name is optional.** Many people have none.
- **Deleting an inquiry is permanent**, behind a confirmation. Delete is a quiet text button beside
  a solid Edit, because it is the rare and destructive action.
- **Empty values read as "Not recorded"**, never `null` or "Invalid date", and age appears only when
  there is a date of birth.
- **The list is paged on the server** (25 per page) so it stays fast as records grow. A trigram
  index for name search would come once there are many thousands of patients.
- **IDs are UUIDs**, so patient URLs cannot be guessed by counting.
- **The JavaScript bundle is not split by route.** It is about 230 kB gzipped.
