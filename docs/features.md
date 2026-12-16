# What a provider can do

Back to the [README](../README.md). The same flows are shown step by step, with screenshots, in
[testing.md](testing.md#what-a-provider-does-step-by-step).

## The list

- **See all patients** in a table, sorted by name, date of birth, status or when they were added,
  25 per page. A record that is not complete yet says what it is missing ("Missing date of birth,
  address"), and each row shows when it was added ("12 days ago").
- **Search by name** (any part of the first, middle or last name) and **filter by status**. Each
  filter shows how many patients it would list. A name can be typed the way the list writes it,
  "Okafor, Maya E.", and still be found.
- The search, filter, sort and page are kept in the URL, so a view can be bookmarked and the Back
  button works. A link with a value the API would reject opens the list with that option's default.
  The defaults come from the shared query schema, so the page and the API cannot disagree.
- **Going back keeps the view.** Opening, editing, adding or deleting a patient and then choosing
  "All patients" returns to the same search, filter, sort and page.
- A very long name or place is cut short with an ellipsis in the list and wraps on the patient page.

## Adding and editing

- **Add a patient with only a first and last name**, and fill in the rest as the family shares it.
- **Names** typed all in lower or upper case are capitalized (`maya` and `MAYA` become `Maya`, and
  `o'brien-smith` becomes `O'Brien-Smith`). Mixed case such as `McDonald` or `de la Cruz` is kept as
  typed, because no rule gets every name right. One and two capital letters (`AJ`) are left alone.
  The API applies the same rule, along with tidying extra spaces and a lower-case state code.
- **Date of birth** accepts `4/17/2018`, `04-17-2018`, `04172018` or a pick from the calendar.
  The form flags future dates immediately. An invalid or unfinished date stays visible when the
  provider leaves the field and must be corrected or cleared before saving. Active requires a date.
- **ZIP code** fills in each empty field. A provider who types a city still gets the state, and
  one who selects a state still gets the city. Changing the five-digit ZIP clears only previous
  autofill. **Use this** applies the suggested city and state. Save waits up to five seconds for
  the lookup. If the ZIP is unknown or the lookup fails, the provider can enter both by hand.
- **Status** offers only the statuses the patient can move to. Active is unavailable until the
  record is complete, and the form says which fields are missing.
- **A possible duplicate** is flagged before saving: a patient with the same first name, last name
  and date of birth, compared after tidying and in any case. The warning links to the existing
  record in a new tab, starts on "Go back", and still lets the provider save. An edit is checked
  only when the name or date of birth changes.
- **Unsaved changes are protected.** Choosing Cancel, a link or the browser's Back button on a form
  that has been changed asks first, with the focus on "Keep editing". Closing or reloading the tab
  gets the browser's own warning.
- **Two edits of the same patient are merged**, and the provider is asked only when both changed the
  same field or the result would break a status rule. See [decisions.md](decisions.md).
- A failed save keeps everything typed, shows each error beside its field and moves the focus to the
  first one.
- **While a save is running the form is locked**, so what is saved is what the form shows, and Save
  cannot be pressed twice. If the provider goes to another page meanwhile, the save still finishes
  and says so, and they stay where they went.

## One patient

- **View** the details, address and status, and a list of what is still needed before the patient
  can be Active.
- **Change only the status** straight from the page, without opening the form.
- **Delete** is offered only for an Inquiry who has never been Active, behind a confirmation that
  starts on "Keep patient". For anyone else the page says why the record is kept and how to close it.
