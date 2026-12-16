import { Radio, Stack, Text } from "@mantine/core";
import { useState } from "react";
import { FIELD_LABELS, type Patient, type PatientInput } from "@patient-records/shared";
import { explainStatusClash, takeFields, type EditField } from "../mergeEdits";
import { formatAddressLines, formatDateOfBirth } from "../patientDisplay";
import { ConfirmDialog } from "./ConfirmDialog";
import { useDialogAnswer } from "./useDialogAnswer";

function formatValue(patient: PatientInput, field: EditField): string {
  if (field === "address") return formatAddressLines(patient.address).join(", ") || "blank";
  if (field === "dateOfBirth") return formatDateOfBirth(patient.dateOfBirth) ?? "blank";
  return patient[field] ?? "blank";
}

interface Conflicts {
  fields: EditField[];
  /** The merged record, with my value in every conflicting field. */
  mine: PatientInput;
  theirs: Patient;
}

type Choices = Partial<Record<EditField, "mine" | "theirs">>;

/**
 * Asks whose value to keep for each field where two edits conflict. Nothing is
 * chosen in advance, so neither side is replaced without someone deciding it.
 *
 * `resolveConflicts` resolves to the record to save, or to null when the
 * provider goes back to the form. Render `dialog` once on the page.
 */
export function useMergeConflicts() {
  const { question, ask, answer } = useDialogAnswer<Conflicts, PatientInput | null>();
  const [choices, setChoices] = useState<Choices>({});

  const resolveConflicts = (conflicts: Conflicts) => {
    setChoices({});
    return ask(conflicts);
  };

  const fields = question?.fields ?? [];
  const allChosen = fields.every((field) => choices[field]);
  const resolved =
    question &&
    takeFields(
      question.mine,
      question.theirs,
      fields.filter((field) => choices[field] === "theirs"),
    );
  const clash =
    question && resolved && allChosen ? explainStatusClash(resolved, question.theirs) : null;

  const dialog = (
    <ConfirmDialog
      opened={question !== null}
      title="This patient was changed while you were editing"
      confirmLabel="Save"
      cancelLabel="Go back"
      danger={false}
      confirmDisabled={!allChosen || clash !== null}
      onConfirm={() => answer(resolved)}
      onClose={() => answer(null)}
    >
      <Text size="sm">
        Some of those changes conflict with what you entered. Choose which to keep. All other
        changes are kept.
      </Text>
      <Stack gap="md" my="md">
        {question?.fields.map((field) => (
          <Radio.Group
            key={field}
            label={FIELD_LABELS[field]}
            value={choices[field] ?? null}
            onChange={(value) =>
              setChoices((current) => ({ ...current, [field]: value as "mine" | "theirs" }))
            }
          >
            <Stack gap={6} mt={6}>
              <Radio value="mine" label={`Entered here: ${formatValue(question.mine, field)}`} />
              <Radio
                value="theirs"
                label={`Already saved: ${formatValue(question.theirs, field)}`}
              />
            </Stack>
          </Radio.Group>
        ))}
      </Stack>
      {clash && (
        <Text size="sm" role="alert">
          {clash} Change one of your choices.
        </Text>
      )}
    </ConfirmDialog>
  );

  return { resolveConflicts, dialog };
}
