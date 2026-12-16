# API

Back to the [README](../README.md).

All endpoints are under `/api` and speak JSON.

| Method   | Path                            | Purpose                                                               | Success | Errors        |
| -------- | ------------------------------- | --------------------------------------------------------------------- | ------- | ------------- |
| `GET`    | `/api/patients`                 | List patients with search, filter, sort and paging                    | 200     | 400           |
| `GET`    | `/api/patients/:id`             | Fetch one patient                                                     | 200     | 404           |
| `POST`   | `/api/patients`                 | Create a patient                                                      | 201     | 400           |
| `PUT`    | `/api/patients/:id`             | Replace the whole record (the edit form)                              | 200     | 400, 404, 409 |
| `PATCH`  | `/api/patients/:id`             | Change the status and nothing else (the quick status change)          | 200     | 400, 404      |
| `DELETE` | `/api/patients/:id`             | Delete an inquiry and its address                                     | 204     | 404, 409      |
| `POST`   | `/api/patients/duplicate-check` | Patients with the same name and date of birth, for the form's warning | 200     | 400           |
| `GET`    | `/api/zip-codes/:zip`           | City and state for a ZIP code or ZIP+4, for the form's autofill       | 200     | 404           |
| `GET`    | `/api/health`                   | Confirms the API can reach the database                               | 200     | 503           |

## A patient

```json
{
  "id": "0b9f6c1e-3d2a-4a57-9c1b-7e5f2d8a4c10",
  "firstName": "Maya",
  "middleName": "Elise",
  "lastName": "Okafor",
  "dateOfBirth": "2018-04-17",
  "status": "Active",
  "address": {
    "line1": "412 Pine Ave",
    "line2": "Apt 3B",
    "city": "Long Beach",
    "state": "CA",
    "postalCode": "90802"
  },
  "version": 1,
  "hasBeenActive": true,
  "createdAt": "2026-12-15T21:00:00.000Z",
  "updatedAt": "2026-12-15T21:00:00.000Z"
}
```

What `POST` and `PUT` take in the body:

| Field                                     | `POST`                              | `PUT`                                   |
| ----------------------------------------- | ----------------------------------- | --------------------------------------- |
| `firstName`, `lastName`                   | Required                            | Required                                |
| `middleName`, `dateOfBirth`, `address`    | Optional, may be `null`             | Optional, but leaving one out clears it |
| `status`                                  | Optional, defaults to `Inquiry`     | Required                                |
| `version`                                 | Not used: a new patient starts at 1 | Required: the version that was edited   |
| `id`                                      | Not used: the server generates it   | Not used: taken from the path           |
| `hasBeenActive`, `createdAt`, `updatedAt` | Not used: set by the server         | Not used: managed by the server         |

A field marked "not used" is ignored if it is sent. An `Active` patient also needs a date of birth
and a full address. `PUT` requires the status so that no one becomes an Inquiry by accident, and
answers `409` with code `OUTDATED_VERSION` if the patient has changed since `version`. `PATCH` takes
only a status, `{ "status": "Active" }`, and refuses any other field.

`hasBeenActive` is set by the server when a patient becomes Active, or is first entered as Active
or Churned, and it is never cleared. `DELETE` answers `409` with code `CONFLICT` unless the patient
is an Inquiry and `hasBeenActive` is false. The message gives the reason, in the same words the
patient page shows.

## The list

Query parameters, all optional: `search`, `status`, `sort` (`lastName`, `dateOfBirth`, `status`,
`createdAt`, `updatedAt`), `order` (`asc`, `desc`), `page`, `pageSize` (1 to 100, default 25).

- Each search word must match part of the first, middle or last name, in any case, so `Maya Okafor`,
  `okafor, maya e.` and `may oka` all find her. It is not a fuzzy search: a misspelled word, such as
  `Okafr`, finds nothing.
- Sorting by date of birth puts patients without one last, in either direction.
- Every sort breaks ties by last name, then first name, then id, so paging is stable while the
  matching patients stay the same. Pages are cut by offset, so if a patient is added, deleted or
  moves in the order while someone is paging, a row can still repeat or be skipped.

The response holds the page and, in `statusCounts`, how many patients match the search in each
status, ignoring the status filter. The filter shows these beside each choice.

```json
{
  "data": [],
  "page": 1,
  "pageSize": 25,
  "total": 60,
  "statusCounts": { "Inquiry": 8, "Onboarding": 8, "Active": 36, "Churned": 8 }
}
```

## The duplicate check

It takes `firstName`, `lastName`, `dateOfBirth` and, when editing, `excludeId`, and answers
`{ "matches": [...] }`, oldest first, at most 5. It is a `POST` because it carries a full name
together with a date of birth, which should not sit in a URL. It never blocks a save: `POST` and
`PUT` accept a duplicate.

The list's search term, by contrast, is a query parameter, so that a view can be bookmarked and the
Back button works. That is a trade-off for a demo with fictional data, and one to revisit before
holding real patients.

## Errors

Every error has the same shape. `code` is one of `VALIDATION_ERROR`, `BAD_REQUEST`,
`PAYLOAD_TOO_LARGE`, `NOT_FOUND`, `ZIP_CODE_NOT_FOUND`, `CONFLICT`, `OUTDATED_VERSION` and
`INTERNAL_ERROR`.

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Some fields are invalid.",
    "fields": {
      "dateOfBirth": "Date of birth cannot be in the future.",
      "address.postalCode": "Enter a 5-digit ZIP code or ZIP+4."
    }
  }
}
```

- `fields` appears for validation errors and is keyed by field path, so the form can show each
  message beside its input.
- Saving an incomplete patient as Active fails this way, with one entry per missing field
  (`"dateOfBirth": "Date of birth is required for Active status."`), whether it comes through
  `POST`, `PUT` or `PATCH`.
- A status change that is not allowed fails on `status` and names what is allowed
  (`"An Inquiry can only move to Onboarding. To remove one that went nowhere, delete it."`).
- A `500` never includes internal details.
