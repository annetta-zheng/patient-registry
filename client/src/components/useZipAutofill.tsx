import { Button } from "@mantine/core";
import type { UseFormReturnType } from "@mantine/form";
import { useEffect, useEffectEvent, useRef, useState, type ReactNode } from "react";
import type { ZipCodeMatch } from "@patient-records/shared";
import { useZipCodeMatch } from "../api/zipCodes";
import type { PatientFormValues } from "./patientFormValues";

const locationFields = ["city", "state"] as const;
type LocationField = (typeof locationFields)[number];

/**
 * Fills in the city and state when the provider enters a ZIP code, without
 * overwriting what they typed themselves. Saving waits for the current lookup.
 */
export function useZipAutofill(form: UseFormReturnType<PatientFormValues>) {
  const { postalCode, city, state } = form.values.address;
  // Skip the initial record, but look up its ZIP if the provider changes back to it.
  const [zipEdited, setZipEdited] = useState(false);
  const lookup = useZipCodeMatch(postalCode, zipEdited);
  const match = zipEdited ? lookup.data : undefined;
  const pending = zipEdited && lookup.isFetching;
  const autoFilled = useRef(new Set<LocationField>());

  const editLocation = (field: LocationField, value: string) => {
    autoFilled.current.delete(field);
    form.setFieldValue(`address.${field}`, value);
  };

  // Retire the previous suggestion immediately, even if the next ZIP is incomplete,
  // unknown or slow. A provider's own edits survive, as does a change to just ZIP+4.
  const change = (next: string) => {
    const { address } = form.getValues();
    if (next.trim().slice(0, 5) !== address.postalCode.trim().slice(0, 5)) {
      for (const field of autoFilled.current) form.setFieldValue(`address.${field}`, "");
      autoFilled.current.clear();
    }
    setZipEdited(true);
    form.setFieldValue("address.postalCode", next);
  };

  const fillIn = (found: ZipCodeMatch, replace = false) => {
    const { address } = form.getValues();
    for (const field of locationFields) {
      const current = address[field].trim();
      if (current === found[field] || (current && !replace)) continue;
      form.setFieldValue(`address.${field}`, found[field]);
      autoFilled.current.add(field);
    }
  };

  const onMatch = useEffectEvent((found: ZipCodeMatch) => fillIn(found));

  useEffect(() => {
    if (match) onMatch(match);
  }, [match]);

  let hint: ReactNode = "City and state fill in when you enter a ZIP code.";
  if (pending) {
    hint = "Looking up city and state…";
  } else if (match && (match.city !== city.trim() || match.state !== state)) {
    hint = (
      <>
        ZIP code {match.postalCode} is in {match.city}, {match.state}.{" "}
        <Button
          variant="subtle"
          size="compact-xs"
          onClick={() => fillIn(match, true)}
          aria-label={`Use ${match.city}, ${match.state} for city and state`}
        >
          Use this
        </Button>
      </>
    );
  } else if (match) {
    hint = `City and state filled in from ZIP code ${match.postalCode}.`;
  } else if (match === null) {
    hint = "We do not recognize this ZIP code. Check it, or enter the city and state yourself.";
  } else if (zipEdited && lookup.isError) {
    hint = "ZIP lookup is unavailable. Enter the city and state yourself.";
  }
  return { hint, pending, change, editLocation };
}
