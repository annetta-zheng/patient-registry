/** What each patient field is called on screen and in messages, by its dotted path. */
export const FIELD_LABELS = {
  firstName: "First name",
  middleName: "Middle name",
  lastName: "Last name",
  dateOfBirth: "Date of birth",
  status: "Status",
  address: "Address",
  "address.line1": "Street address",
  "address.line2": "Apartment, suite or unit",
  "address.postalCode": "ZIP code",
  "address.city": "City",
  "address.state": "State",
} as const;
