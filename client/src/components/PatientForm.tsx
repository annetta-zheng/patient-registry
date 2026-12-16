import {
  Alert,
  Button,
  Fieldset,
  Group,
  Select,
  SimpleGrid,
  Stack,
  Text,
  TextInput,
  type ComboboxItem,
  type OptionsFilter,
} from "@mantine/core";
import { DateInput } from "@mantine/dates";
import { useForm } from "@mantine/form";
import { IconAlertCircle } from "@tabler/icons-react";
import { useRef, useState } from "react";
import { flushSync } from "react-dom";
import {
  capitalizeName,
  FIELD_LABELS,
  getMissingFields,
  IN_CARE_STATUS,
  parseTypedDate,
  patientInputSchema,
  STATUS_DESCRIPTIONS,
  toFieldErrors,
  US_STATES,
  type Patient,
  type PatientInput,
} from "@patient-records/shared";
import { ApiError } from "../api/http";
import { explainUnavailableStatus, statusOptions } from "../statusAvailability";
import { joinFieldLabels } from "../patientDisplay";
import { toFormValues, type PatientFormValues } from "./patientFormValues";
import { useUnsavedChangesGuard } from "./useUnsavedChangesGuard";
import { useZipAutofill } from "./useZipAutofill";

type NameField = "firstName" | "middleName" | "lastName";

/** The same schema the API enforces, so the form and server agree on every rule. */
function validate(values: PatientFormValues) {
  const result = patientInputSchema.safeParse(values);
  return result.success ? {} : toFieldErrors(result.error);
}

const STATE_OPTIONS: ComboboxItem[] = US_STATES.map((state) => ({
  value: state.code,
  label: state.name,
}));

/** Everything a patient in care needs, as the form's introduction names it. */
const NEEDED_FOR_CARE = joinFieldLabels(getMissingFields({}, IN_CARE_STATUS));

/** Typing "or" or "oregon" both find Oregon. */
const filterStates: OptionsFilter = ({ options, search }) => {
  const query = search.trim().toLowerCase();
  return (options as ComboboxItem[]).filter(
    (option) => option.label.toLowerCase().includes(query) || option.value.toLowerCase() === query,
  );
};

interface PatientFormProps {
  /** Present when editing; absent when adding a patient. */
  patient?: Patient;
  submitLabel: string;
  /** Should reject with an `ApiError` on failure so the form can show what went wrong. */
  onSubmit: (input: PatientInput) => Promise<unknown>;
  onCancel: () => void;
}

export function PatientForm({ patient, submitLabel, onSubmit, onCancel }: PatientFormProps) {
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const form = useForm<PatientFormValues>({
    initialValues: toFormValues(patient),
    validate,
    // Give feedback on typed birthdays before submission, including unfinished dates.
    validateInputOnChange: false,
    validateInputOnBlur: ["dateOfBirth"],
    clearInputErrorOnChange: true,
  });

  const zip = useZipAutofill(form);
  // While a save is running the page may move on by itself; that is not leaving unsaved work.
  const saving = useRef(false);
  const unsavedChanges = useUnsavedChangesGuard(() => form.isDirty() && !saving.current);
  const errorCount = Object.keys(form.errors).length;

  // Only the name is needed to save. Fields a status requires are marked once it is picked.
  const requiredByStatus = new Set<string>(
    getMissingFields({}, form.values.status).map((field) => field.path),
  );
  const isRequired = (path: string) => requiredByStatus.has(path);

  // Mantine only calls onChange for a real date or an explicit clear. Keep unfinished
  // text in the form too, so blur and Enter validate what the provider actually typed.
  const parseBirthday = (text: string) => {
    const parsed = parseTypedDate(text);
    if (!parsed) form.setFieldValue("dateOfBirth", text);
    return parsed;
  };
  const dateOfBirth = parseTypedDate(form.values.dateOfBirth);
  const statusFields = { address: form.values.address, dateOfBirth };
  const unavailableStatus = explainUnavailableStatus(statusFields, patient?.status);

  // --- Names: capitalize by default --------------------------------------

  const nameInputProps = (field: NameField) => {
    const inputProps = form.getInputProps(field);
    return {
      ...inputProps,
      autoCapitalize: "words",
      onBlur: (event: React.FocusEvent<HTMLInputElement>) => {
        inputProps.onBlur?.(event);
        form.setFieldValue(field, capitalizeName(form.getValues()[field]));
      },
    };
  };

  // --- Submit ---------------------------------------------------------------

  const handleSubmit = async (values: PatientFormValues) => {
    if (zip.pending) return;
    setSubmitError(null);
    // The fields are locked from here until the save is over, so what is saved is what is shown.
    setSubmitting(true);
    saving.current = true;
    let refusedFields: Record<string, unknown> | undefined;
    try {
      await onSubmit(patientInputSchema.parse(values));
    } catch (error) {
      if (error instanceof ApiError && error.fields) {
        // The server found something the browser did not: show it on the fields.
        form.setErrors(error.fields);
        refusedFields = error.fields;
      } else {
        setSubmitError(
          error instanceof Error ? error.message : "Something went wrong. Please try again.",
        );
      }
    } finally {
      saving.current = false;
      // Unlock the fields before moving the focus: a locked field cannot take it.
      flushSync(() => setSubmitting(false));
    }
    if (refusedFields) focusFirstError(refusedFields);
  };

  /** Moves focus to the first invalid field so keyboard and screen reader users land on it. */
  const focusFirstError = (errors: Record<string, unknown>) => {
    const firstInvalid = FIELD_ORDER.find((field) => field in errors);
    if (firstInvalid) form.getInputNode(firstInvalid)?.focus();
  };

  return (
    <>
      <form onSubmit={form.onSubmit(handleSubmit, focusFirstError)} noValidate autoComplete="off">
        <Stack gap="lg">
          {(errorCount > 0 || submitError) && (
            <Alert
              color="red"
              icon={<IconAlertCircle />}
              role="alert"
              title="The patient was not saved"
            >
              {submitError ??
                (errorCount === 1
                  ? "1 field needs your attention."
                  : `${errorCount} fields need your attention.`)}
            </Alert>
          )}

          <Text size="sm" c="dimmed">
            Only first and last name are needed to save. Fill in the rest as the family shares it;
            an {IN_CARE_STATUS} patient needs a {NEEDED_FOR_CARE}.
          </Text>

          <Fieldset legend="Name" disabled={submitting}>
            <SimpleGrid cols={{ base: 1, sm: 3 }}>
              <TextInput
                label={FIELD_LABELS.firstName}
                withAsterisk
                {...nameInputProps("firstName")}
              />
              <TextInput
                label={`${FIELD_LABELS.middleName} (optional)`}
                {...nameInputProps("middleName")}
              />
              <TextInput
                label={FIELD_LABELS.lastName}
                withAsterisk
                {...nameInputProps("lastName")}
              />
            </SimpleGrid>
          </Fieldset>

          <Fieldset legend="Details" disabled={submitting}>
            <SimpleGrid cols={{ base: 1, sm: 2 }}>
              <DateInput
                label={FIELD_LABELS.dateOfBirth}
                description="Month, day, year. For example 04/17/2018."
                placeholder="MM/DD/YYYY"
                withAsterisk={isRequired("dateOfBirth")}
                valueFormat="MM/DD/YYYY"
                dateParser={parseBirthday}
                fixOnBlur={dateOfBirth !== null || !form.values.dateOfBirth}
                defaultLevel={patient ? "month" : "decade"}
                clearable
                clearButtonProps={{ "aria-label": "Clear date of birth" }}
                {...form.getInputProps("dateOfBirth")}
                value={dateOfBirth}
                onChange={(value) => {
                  form.setFieldValue("dateOfBirth", value ?? "");
                  // Say straight away why a complete date is not acceptable (for example, in
                  // the future) instead of waiting for the provider to submit.
                  if (value) form.validateField("dateOfBirth");
                }}
              />
              <Select
                label={FIELD_LABELS.status}
                description={
                  <>
                    {STATUS_DESCRIPTIONS[form.values.status]}
                    {unavailableStatus && (
                      <>
                        <br />
                        {unavailableStatus}
                      </>
                    )}
                  </>
                }
                withAsterisk
                data={statusOptions(statusFields, patient?.status)}
                allowDeselect={false}
                {...form.getInputProps("status")}
              />
            </SimpleGrid>
          </Fieldset>

          <Fieldset legend={FIELD_LABELS.address} disabled={submitting}>
            <Stack>
              <SimpleGrid cols={{ base: 1, sm: 2 }}>
                <TextInput
                  label={FIELD_LABELS["address.line1"]}
                  withAsterisk={isRequired("address.line1")}
                  {...form.getInputProps("address.line1")}
                />
                <TextInput
                  label={`${FIELD_LABELS["address.line2"]} (optional)`}
                  {...form.getInputProps("address.line2")}
                />
              </SimpleGrid>
              <SimpleGrid cols={{ base: 1, sm: 3 }}>
                <TextInput
                  label={FIELD_LABELS["address.postalCode"]}
                  withAsterisk={isRequired("address.postalCode")}
                  inputMode="numeric"
                  maxLength={10}
                  {...form.getInputProps("address.postalCode")}
                  onChange={(event) => zip.change(event.currentTarget.value)}
                />
                <TextInput
                  label={FIELD_LABELS["address.city"]}
                  withAsterisk={isRequired("address.city")}
                  {...form.getInputProps("address.city")}
                  onChange={(event) => zip.editLocation("city", event.currentTarget.value)}
                />
                <Select
                  label={FIELD_LABELS["address.state"]}
                  withAsterisk={isRequired("address.state")}
                  placeholder="Search by name or code"
                  data={STATE_OPTIONS}
                  filter={filterStates}
                  searchable
                  nothingFoundMessage="No state matches"
                  {...form.getInputProps("address.state")}
                  value={form.values.address.state || null}
                  onChange={(value) => zip.editLocation("state", value ?? "")}
                />
              </SimpleGrid>
              {/* Always in the page so screen readers announce the hint when it appears. */}
              <Text size="sm" c="dimmed" role="status" aria-live="polite">
                {zip.hint}
              </Text>
            </Stack>
          </Fieldset>

          <Group justify="flex-end">
            <Button variant="default" onClick={onCancel} disabled={submitting}>
              Cancel
            </Button>
            <Button type="submit" loading={submitting} disabled={zip.pending}>
              {submitLabel}
            </Button>
          </Group>
        </Stack>
      </form>
      {/* Outside the form, so its buttons can never submit it. */}
      {unsavedChanges.dialog}
    </>
  );
}

/** Fields in the order they appear, used to find the first one with an error. */
const FIELD_ORDER = [
  "firstName",
  "middleName",
  "lastName",
  "dateOfBirth",
  "status",
  "address.line1",
  "address.line2",
  "address.postalCode",
  "address.city",
  "address.state",
] as const;
