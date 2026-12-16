import { Anchor, List, Text } from "@mantine/core";
import { Link } from "react-router-dom";
import {
  formatFullName,
  identityToCheck,
  type Patient,
  type PatientIdentity,
  type PatientInput,
} from "@patient-records/shared";
import { findPossibleDuplicates } from "../api/patients";
import { formatDateOfBirth, formatLocation } from "../patientDisplay";
import { ConfirmDialog } from "./ConfirmDialog";
import { useDialogAnswer } from "./useDialogAnswer";

interface EditedPatient {
  patientId: string;
  /** A name and date of birth that are already settled, so they are not asked about. */
  confirmedIdentity: PatientIdentity;
}

/**
 * Asks before saving a patient who may already be in the app: the same first
 * name, last name and date of birth. It is a warning, not a rule. Two patients
 * can share both, so the provider can always save anyway.
 *
 * `confirmSave` resolves to true when the save should go ahead. For an edit,
 * say who is `edited`. Render `dialog` once on the page.
 */
export function useDuplicateWarning(saveLabel: string) {
  const { question: matches, ask, answer } = useDialogAnswer<Patient[], boolean>();

  const confirmSave = async (input: PatientInput, edited?: EditedPatient): Promise<boolean> => {
    const identity = identityToCheck(input, edited?.confirmedIdentity);
    if (!identity) return true;

    let found: Patient[];
    try {
      const check = { ...identity, excludeId: edited?.patientId };
      found = (await findPossibleDuplicates(check)).matches;
    } catch {
      // Only a warning: if the check itself fails, the save goes ahead.
      return true;
    }
    return found.length === 0 || ask(found);
  };

  const dialog = (
    <ConfirmDialog
      opened={matches !== null}
      title="This patient may already be here"
      confirmLabel={saveLabel}
      cancelLabel="Go back"
      danger={false}
      onConfirm={() => answer(true)}
      onClose={() => answer(false)}
    >
      <Text size="sm">
        {matches?.length === 1 ? "A patient has" : `${matches?.length ?? 0} patients have`} the same
        name and date of birth:
      </Text>
      <List size="sm" my="sm" spacing={4}>
        {matches?.map((match) => (
          <List.Item key={match.id}>
            {/* A new tab keeps what the provider has typed here. */}
            <Anchor component={Link} to={`/patients/${match.id}`} target="_blank" fw={600}>
              {formatFullName(match)}
            </Anchor>
            {[formatDateOfBirth(match.dateOfBirth), match.status, formatLocation(match.address)]
              .filter(Boolean)
              .map((part) => ` · ${part}`)
              .join("")}
          </List.Item>
        ))}
      </List>
      <Text size="sm">Check the record first. Save only if this is a different patient.</Text>
    </ConfirmDialog>
  );

  return { confirmSave, dialog };
}
