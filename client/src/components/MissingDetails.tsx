import { Alert, Button, Group, List, Text } from "@mantine/core";
import { IconAlertTriangle, IconPencil } from "@tabler/icons-react";
import { Link } from "react-router-dom";
import { getMissingFields, IN_CARE_STATUS, type Patient } from "@patient-records/shared";
import { summarizeMissingFields } from "../patientDisplay";

/** What a patient still needs before they can be in care, or an empty list. */
function missingForCare(patient: Patient) {
  return getMissingFields(patient, IN_CARE_STATUS);
}

// Mantine's orange text falls short of 4.5:1 on white and on its light orange, so use a darker
// orange: 5.8:1 on white and 5.3:1 on the alert's background.
const NOTE_COLOR = "#b3400a";

/** One line under the patient's name in the list. Nothing when the record is complete. */
export function MissingDetailsNote({ patient }: { patient: Patient }) {
  const missing = missingForCare(patient);
  if (missing.length === 0) return null;

  return (
    <Group gap={4} wrap="nowrap" mt={2}>
      <IconAlertTriangle size={14} color={NOTE_COLOR} aria-hidden />
      <Text size="xs" c={NOTE_COLOR}>
        Missing {summarizeMissingFields(missing)}
      </Text>
    </Group>
  );
}

/** The detail page's callout: each missing field, and a way to add them. */
export function MissingDetailsAlert({ patient }: { patient: Patient }) {
  const missing = missingForCare(patient);
  if (missing.length === 0) return null;

  return (
    <Alert
      color="orange"
      variant="light"
      icon={<IconAlertTriangle aria-hidden />}
      title={`Details needed before this patient can be ${IN_CARE_STATUS}`}
      styles={{ title: { color: NOTE_COLOR } }}
    >
      <Group justify="space-between" align="flex-end" gap="md">
        <List size="sm" spacing={2}>
          {missing.map((field) => (
            <List.Item key={field.path}>{field.label}</List.Item>
          ))}
        </List>
        <Button
          component={Link}
          to={`/patients/${patient.id}/edit`}
          variant="white"
          color="dark"
          size="xs"
          leftSection={<IconPencil size={14} aria-hidden />}
        >
          Add details
        </Button>
      </Group>
    </Alert>
  );
}
