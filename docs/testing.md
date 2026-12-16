# Testing

Back to the [README](../README.md).

## The checks

`npm run check` runs, in order, and stops at the first failure:

1. **Type check** of all three workspaces, the end-to-end tests and the seed generator.
2. **ESLint** with typescript-eslint, react-hooks and jsx-a11y.
3. **Prettier** in check mode.
4. **Architecture rules** with dependency-cruiser
   ([`.dependency-cruiser.cjs`](../.dependency-cruiser.cjs)):
   - only the repository layer (`server/src/db` and `*Repository.ts` files) imports the PostgreSQL
     client, and routes reach the database only through a repository;
   - routes import the service but never a repository, a service imports only its repository and
     `shared`, and nothing but `app.ts` imports routes;
   - `client` never imports `server`, and `shared` imports neither;
   - no circular imports.

   Imports cannot show where SQL is written, so an ESLint rule in
   [`eslint.config.js`](../eslint.config.js) flags SQL strings outside the repository layer. Tests
   are exempt from both, as they query the database directly to prove its constraints.

5. **All tests with coverage** (V8). Each workspace prints a summary and writes an HTML report to
   its `coverage/` folder.

Two reports are not part of `check`: `npm run report:unused` (knip) lists unused files, exports and
dependencies, and `npm run report:duplicates` (jscpd) lists duplicated code.

## Unit, component and integration tests

`npm test` runs 383 tests. PostgreSQL must be running. The tests create and use their own database.
Line coverage is about 97% in `shared`, 91% in `server` and 98% in `client`.
What stays uncovered is mostly start-up code: `server/src/index.ts`, `server/src/seed/run.ts`,
`client/src/main.tsx` and the theme.

### `shared/`: 81 tests

- Date handling: leap years, ages, typed dates, no day shift.
- The validation schema, name capitalization, and tidying spaces, case and hidden characters.
- The duplicate check's input and when a check is needed.
- The status rules: what Active needs, which status changes are refused and the reason given, who
  can be deleted and the reason for each kept record, and when a patient is marked as having been
  Active.
- Reading list options from a link.

### `server/`: 189 tests

- **The service, called directly.** The Active rule. All twelve status changes through both `PUT`
  and `PATCH`. The delete rule, including a patient who was Active and is an Inquiry again. The
  README diagram matching the table. The version counter.
- **Changes that land in the middle of someone else's edit.** A full update is refused, a status
  change keeps a rename and notices a cleared field, and a delete sees a status change made
  meanwhile.
- **Every endpoint against a real PostgreSQL test database.** Names-only create, incomplete and
  complete Active, `PUT` with its required status and version, `PATCH` with nothing but a status,
  delete 409 and 204, validation, full-name search, the duplicate check, status counts, sorting with
  blanks, paging with tied names.
- **The database itself.** Its constraints, the status enum matching the shared list, and the seed
  data and reset.
- **The app.** Health 503 when the database is down, 413 for a large body, a failed rollback that
  keeps the original error, 500 without internal details, the built client served for app addresses
  while unknown API routes stay JSON 404.
- **Migrations.** Name order, applied once, a failed file leaves no trace, and two servers starting
  together run each file once.
- **Database safety.** The checks that keep `npm run seed` and the tests away from the wrong
  database.
- **The 30 messy inputs**, each checked as stored and read back, or refused with nothing stored. See
  [fictional-data.md](fictional-data.md).

### `client/`: 113 tests

- **The form.** Errors, focus, capitalization, typed dates, ZIP autofill, why Active is unavailable,
  and field order matching the missing-details lists. Invalid birthdays stay visible until corrected
  or cleared. A slow or unsuccessful ZIP lookup cannot carry over an old autofilled city or state.
  Changing the ZIP preserves a manually entered city or state and fills the other field if empty.
- **The list.** Missing details, "Not recorded", search, status filter and counts, sort, paging,
  clearing search and filter, row click, bad links.
- **The patient page.** Delete only for an inquiry who has never been Active, the confirm dialog
  starting on "Keep patient", a refused delete, a status change that sends only the status, a picker
  that lists only allowed changes, not found, load errors, and a status change that is not undone
  on screen when an older request for the patient answers after it.
- **Adding and editing, through the app's routes.** `PUT` sends the whole record, Cancel saves
  nothing, the duplicate warning with "Go back" and "Add anyway", two edits merged with a choice
  for each conflict, and no save that breaks the Active rule.
- **While a save is running.** Every field is locked, a second press of Save adds nothing, and a
  provider who goes to another page meanwhile is not pulled back when the save finishes.
- **Moving between pages.** Going back to the list with the same search and filter, being asked
  before leaving a form with unsaved changes, and focus moving to the new page.
- Recovery from a page that cannot render, the API client's error messages and retry rule, and the
  display helpers for partial records.

## End-to-end tests

`npm run e2e` builds the app and runs thirteen tests of what a provider does, in real Chrome. Each
one is shown step by step, with a screenshot of every step, [at the end of this page](#what-a-provider-does-step-by-step).

Besides the everyday flows, they cover what should not happen: a patient who was Active cannot be
deleted after being moved back to Inquiry, a save that fails on the server keeps everything typed
and adds the patient once when it is tried again, and leaving a changed form asks first.

They need PostgreSQL running and Google Chrome installed, so they are not part of `npm run check`
(which does type-check and lint them). They use the same test database as `npm test`, so do not run
both at once. Each test starts from the 60 fictional patients, adds its own through the API, and
then works only through the page. A failure leaves a screenshot and a trace in `e2e/test-results`.

`npm run e2e:docs` runs the same tests once and, if they all pass, writes the section below and its
screenshots again from the tests' titles and steps. It also retakes the eight pictures the README
shows, in `docs/screenshots`, from the same fictional patients
([`readme.screenshots.ts`](../e2e/readme.screenshots.ts)). Run it after changing a test or the
interface, so no picture is left showing an old screen.

### What a provider does, step by step

<!-- e2e:start -->

<!-- Generated by `npm run e2e:docs`. Do not edit: change the tests in e2e/ and run it again. -->

Each section is an end-to-end test that passed in Chrome, and each picture is the screen at the end
of that step. This part of the page is generated from the run by `npm run e2e:docs`, so it always
says what the tests do. Every patient is fictional. Grey boxes cover text that changes with today's
date, such as ages and "5 days ago".

#### 1. Add an inquiry with only a name

1. Open the patient list

   ![Open the patient list](e2e/screenshots/01-01-open-the-patient-list.png)

2. Choose Add patient

   ![Choose Add patient](e2e/screenshots/01-02-choose-add-patient.png)

3. Enter a first and last name, and nothing else

   ![Enter a first and last name, and nothing else](e2e/screenshots/01-03-enter-a-first-and-last-name.png)

4. Save the inquiry

   ![Save the inquiry](e2e/screenshots/01-04-save-the-inquiry.png)

5. Find it in the list, with a note of what is missing

   ![Find it in the list, with a note of what is missing](e2e/screenshots/01-05-find-it-in-the-list-with.png)

#### 2. Submit an empty form and see what is needed

1. Open the form to add a patient

   ![Open the form to add a patient](e2e/screenshots/02-01-open-the-form-to-add-a.png)

2. Save without filling anything in: only the names are asked for

   ![Save without filling anything in: only the names are asked for](e2e/screenshots/02-02-save-without-filling-anything-in.png)

3. Start typing: the cursor is already in the first name

   ![Start typing: the cursor is already in the first name](e2e/screenshots/02-03-start-typing.png)

#### 3. Enter a ZIP code to fill in the city and state

1. Open the form to add a patient

   ![Open the form to add a patient](e2e/screenshots/03-01-open-the-form-to-add-a.png)

2. Enter a ZIP code: the city and state fill in

   ![Enter a ZIP code: the city and state fill in](e2e/screenshots/03-02-enter-a-zip-code.png)

3. Change the city, then the ZIP code: the typed city stays, and Use this is offered

   ![Change the city, then the ZIP code: the typed city stays, and Use this is offered](e2e/screenshots/03-03-change-the-city-then-the-zip.png)

4. Choose Use this: the ZIP code's city replaces it

   ![Choose Use this: the ZIP code's city replaces it](e2e/screenshots/03-04-choose-use-this.png)

#### 4. Complete an onboarding patient and make them Active

1. Open the patient

   ![Open the patient](e2e/screenshots/04-01-open-the-patient.png)

2. Open the status picker: Active cannot be chosen

   ![Open the status picker: Active cannot be chosen](e2e/screenshots/04-02-open-the-status-picker.png)

3. Close the picker: the reason is below it

   ![Close the picker: the reason is below it](e2e/screenshots/04-03-close-the-picker.png)

4. Edit the patient and add the street address

   ![Edit the patient and add the street address](e2e/screenshots/04-04-edit-the-patient-and-add-the.png)

5. Save the changes

   ![Save the changes](e2e/screenshots/04-05-save-the-changes.png)

6. Open the status picker: Active can now be chosen

   ![Open the status picker: Active can now be chosen](e2e/screenshots/04-06-open-the-status-picker.png)

7. Change status to Active

   ![Change status to Active](e2e/screenshots/04-07-change-status-to-active.png)

#### 5. See only the statuses a patient can move to

1. Open an inquiry

   ![Open an inquiry](e2e/screenshots/05-01-open-an-inquiry.png)

2. Open the status picker: an Inquiry can only move to Onboarding

   ![Open the status picker: an Inquiry can only move to Onboarding](e2e/screenshots/05-02-open-the-status-picker.png)

3. Open a patient who left the practice

   ![Open a patient who left the practice](e2e/screenshots/05-03-open-a-patient-who-left-the.png)

4. Open the status picker: they can return to Onboarding or Active

   ![Open the status picker: they can return to Onboarding or Active](e2e/screenshots/05-04-open-the-status-picker.png)

#### 6. Delete a junk inquiry, but not a patient who has started

1. Open a junk inquiry

   ![Open a junk inquiry](e2e/screenshots/06-01-open-a-junk-inquiry.png)

2. Choose Delete: the app asks to confirm

   ![Choose Delete: the app asks to confirm](e2e/screenshots/06-02-choose-delete.png)

3. Confirm: the list opens

   ![Confirm: the list opens](e2e/screenshots/06-03-confirm.png)

4. Search for the inquiry: it is gone

   ![Search for the inquiry: it is gone](e2e/screenshots/06-04-search-for-the-inquiry.png)

5. Open a patient in onboarding: there is no Delete button, and the page says why

   ![Open a patient in onboarding: there is no Delete button, and the page says why](e2e/screenshots/06-05-open-a-patient-in-onboarding.png)

6. Open an inquiry who was Active before: there is no Delete either, because they received care

   ![Open an inquiry who was Active before: there is no Delete either, because they received care](e2e/screenshots/06-06-open-an-inquiry-who-was-active.png)

#### 7. Search by name and filter by status

1. Open the patient list

   ![Open the patient list](e2e/screenshots/07-01-open-the-patient-list.png)

2. Search for "maya oka"

   ![Search for "maya oka"](e2e/screenshots/07-02-search-for-maya-oka.png)

3. Search for "oka": each status shows how many match

   ![Search for "oka": each status shows how many match](e2e/screenshots/07-03-search-for-oka.png)

4. Filter by Inquiry: the list shows the 2 it counted

   ![Filter by Inquiry: the list shows the 2 it counted](e2e/screenshots/07-04-filter-by-inquiry.png)

5. Filter by Onboarding: the list shows the 1 it counted

   ![Filter by Onboarding: the list shows the 1 it counted](e2e/screenshots/07-05-filter-by-onboarding.png)

6. Filter by Active: the list shows the 1 it counted

   ![Filter by Active: the list shows the 1 it counted](e2e/screenshots/07-06-filter-by-active.png)

7. Filter by Churned: the list shows the 0 it counted

   ![Filter by Churned: the list shows the 0 it counted](e2e/screenshots/07-07-filter-by-churned.png)

8. Filter by Inquiry and reload: the search and filter are kept

   ![Filter by Inquiry and reload: the search and filter are kept](e2e/screenshots/07-08-filter-by-inquiry-and-reload.png)

9. Open one of them

   ![Open one of them](e2e/screenshots/07-09-open-one-of-them.png)

10. Go back to All patients: the search and filter are still there

![Go back to All patients: the search and filter are still there](e2e/screenshots/07-10-go-back-to-all-patients.png)

#### 8. Sort the list and go through its pages

1. Open the patient list: 25 to a page

   ![Open the patient list: 25 to a page](e2e/screenshots/08-01-open-the-patient-list.png)

2. Sort by date added, oldest first

   ![Sort by date added, oldest first](e2e/screenshots/08-02-sort-by-date-added-oldest-first.png)

3. Sort again, newest first

   ![Sort again, newest first](e2e/screenshots/08-03-sort-again-newest-first.png)

4. Go to the second page

   ![Go to the second page](e2e/screenshots/08-04-go-to-the-second-page.png)

5. Type page 99 in the address bar: the last page opens

   ![Type page 99 in the address bar: the last page opens](e2e/screenshots/08-05-type-page-99-in-the-address.png)

#### 9. Be warned about a possible duplicate

1. Enter an existing patient's name and date of birth

   ![Enter an existing patient's name and date of birth](e2e/screenshots/09-01-enter-an-existing-patient-s-name.png)

2. Save: the app shows the patient who may be the same

   ![Save: the app shows the patient who may be the same](e2e/screenshots/09-02-save.png)

3. Go back: the form is as it was

   ![Go back: the form is as it was](e2e/screenshots/09-03-go-back.png)

4. Save again and choose Add anyway

   ![Save again and choose Add anyway](e2e/screenshots/09-04-save-again-and-choose-add-anyway.png)

5. Find both patients in the list, sorted by status

   ![Find both patients in the list, sorted by status](e2e/screenshots/09-05-find-both-patients-in-the-list.png)

#### 10. Correct a patient's details

1. Open an Active patient and choose Edit

   ![Open an Active patient and choose Edit](e2e/screenshots/10-01-open-an-active-patient-and-choose.png)

2. Correct the last name and date of birth, and clear the middle name

   ![Correct the last name and date of birth, and clear the middle name](e2e/screenshots/10-02-correct-the-last-name-and-date.png)

3. Replace the address: the new ZIP code offers its city

   ![Replace the address: the new ZIP code offers its city](e2e/screenshots/10-03-replace-the-address.png)

4. Save the changes: the patient page shows them

   ![Save the changes: the patient page shows them](e2e/screenshots/10-04-save-the-changes.png)

5. Reload the page: every change was stored, and nothing else moved

   ![Reload the page: every change was stored, and nothing else moved](e2e/screenshots/10-05-reload-the-page.png)

#### 11. Keep what was typed when a save fails

1. Fill in a new patient with a full address

   ![Fill in a new patient with a full address](e2e/screenshots/11-01-fill-in-a-new-patient-with.png)

2. Save while the server is failing: the form says so and keeps everything

   ![Save while the server is failing: the form says so and keeps everything](e2e/screenshots/11-02-save-while-the-server-is-failing.png)

3. Save again once the server is back: the patient is added

   ![Save again once the server is back: the patient is added](e2e/screenshots/11-03-save-again-once-the-server-is.png)

4. Search the list: the patient is there once

   ![Search the list: the patient is there once](e2e/screenshots/11-04-search-the-list.png)

#### 12. Be asked before leaving a form with unsaved changes

1. Choose Add patient from the list and type a name

   ![Choose Add patient from the list and type a name](e2e/screenshots/12-01-choose-add-patient-from-the-list.png)

2. Choose Cancel: the app asks first, with Keep editing in focus

   ![Choose Cancel: the app asks first, with Keep editing in focus](e2e/screenshots/12-02-choose-cancel.png)

3. Choose Keep editing: the form is as it was typed

   ![Choose Keep editing: the form is as it was typed](e2e/screenshots/12-03-choose-keep-editing.png)

4. Press the browser's Back button: the app asks again

   ![Press the browser's Back button: the app asks again](e2e/screenshots/12-04-press-the-browser-s-back-button.png)

5. Choose Discard changes: the list opens, and nothing was saved

   ![Choose Discard changes: the list opens, and nothing was saved](e2e/screenshots/12-05-choose-discard-changes.png)

#### 13. Edit the same patient on two devices

1. Open the same patient on both devices: to edit on the first, to view on the second

   **First device**

   ![First device: Open the same patient on both devices: to edit on the first, to view on the second](e2e/screenshots/13-01-open-the-same-patient-on-both-first-device.png)

   **Second device**

   ![Second device: Open the same patient on both devices: to edit on the first, to view on the second](e2e/screenshots/13-01-open-the-same-patient-on-both-second-device.png)

2. Change status to Active on the second device

   **First device**

   ![First device: Change status to Active on the second device](e2e/screenshots/13-02-change-status-to-active-on-the-first-device.png)

   **Second device**

   ![Second device: Change status to Active on the second device](e2e/screenshots/13-02-change-status-to-active-on-the-second-device.png)

3. Clear the date of birth on the first device: saving asks which of the two changes to keep

   **First device**

   ![First device: Clear the date of birth on the first device: saving asks which of the two changes to keep](e2e/screenshots/13-03-clear-the-date-of-birth-on-first-device.png)

   **Second device**

   ![Second device: Clear the date of birth on the first device: saving asks which of the two changes to keep](e2e/screenshots/13-03-clear-the-date-of-birth-on-second-device.png)

4. Keep Active without a date of birth: refused, with the reason

   **First device**

   ![First device: Keep Active without a date of birth: refused, with the reason](e2e/screenshots/13-04-keep-active-without-a-date-of-first-device.png)

   **Second device**

   ![Second device: Keep Active without a date of birth: refused, with the reason](e2e/screenshots/13-04-keep-active-without-a-date-of-second-device.png)

5. Keep the saved date of birth instead: the patient is saved

   **First device**

   ![First device: Keep the saved date of birth instead: the patient is saved](e2e/screenshots/13-05-keep-the-saved-date-of-birth-first-device.png)

   **Second device**

   ![Second device: Keep the saved date of birth instead: the patient is saved](e2e/screenshots/13-05-keep-the-saved-date-of-birth-second-device.png)

6. Open the patient to edit on both devices

   **First device**

   ![First device: Open the patient to edit on both devices](e2e/screenshots/13-06-open-the-patient-to-edit-on-first-device.png)

   **Second device**

   ![Second device: Open the patient to edit on both devices](e2e/screenshots/13-06-open-the-patient-to-edit-on-second-device.png)

7. Save a new street address on the second device

   **First device**

   ![First device: Save a new street address on the second device](e2e/screenshots/13-07-save-a-new-street-address-on-first-device.png)

   **Second device**

   ![Second device: Save a new street address on the second device](e2e/screenshots/13-07-save-a-new-street-address-on-second-device.png)

8. Save a middle name on the first device: both changes are kept, and nothing is asked

   **First device**

   ![First device: Save a middle name on the first device: both changes are kept, and nothing is asked](e2e/screenshots/13-08-save-a-middle-name-on-the-first-device.png)

   **Second device**

   ![Second device: Save a middle name on the first device: both changes are kept, and nothing is asked](e2e/screenshots/13-08-save-a-middle-name-on-the-second-device.png)

<!-- e2e:end -->
