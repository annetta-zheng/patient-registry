import {
  Box,
  Button,
  Paper,
  Select,
  SimpleGrid,
  Stack,
  Text,
  Title,
  VisuallyHidden,
} from "@mantine/core";
import { useDisclosure, useDocumentTitle } from "@mantine/hooks";
import { notifications } from "@mantine/notifications";
import { IconPencil, IconTrash } from "@tabler/icons-react";
import type { ReactNode } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  decideDelete,
  FIELD_LABELS,
  formatFullName,
  STATUS_DESCRIPTIONS,
  US_STATES,
  type Patient,
  type PatientStatus,
} from "@patient-records/shared";
import { describeError } from "../api/http";
import { useChangePatientStatus, useDeletePatient, usePatient } from "../api/patients";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { MissingDetailsAlert } from "../components/MissingDetails";
import { NotRecorded } from "../components/NotRecorded";
import { PageHeader } from "../components/PageHeader";
import { PatientUnavailable } from "../components/PageStates";
import { StatusBadge } from "../components/StatusBadge";
import { useListReturn } from "../listReturn";
import { formatAddressLines, formatAge, formatDateOfBirth } from "../patientDisplay";
import { explainUnavailableStatus, statusOptions } from "../statusAvailability";

const dateTimeFormat = new Intl.DateTimeFormat(undefined, {
  dateStyle: "medium",
  timeStyle: "short",
});

function Detail({ term, children }: { term: string; children: ReactNode }) {
  return (
    <div>
      <dt className="detail-term">{term}</dt>
      <dd className="detail-value">{children}</dd>
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Paper withBorder p="lg" component="section">
      <Title order={2} size="h5" mb="md">
        {title}
      </Title>
      {children}
    </Paper>
  );
}

/** Moves a patient to another status without opening the whole edit form. */
function StatusSelect({ patient }: { patient: Patient }) {
  const statusChange = useChangePatientStatus(patient.id);

  const changeStatus = (status: PatientStatus) =>
    statusChange.mutate(status, {
      onSuccess: () =>
        notifications.show({
          color: "green",
          message: `${formatFullName(patient)} is now ${status}.`,
        }),
      onError: (error) =>
        notifications.show({
          color: "red",
          title: "The status was not changed",
          message: describeError(error),
        }),
    });

  return (
    <Select
      label="Change status"
      // A status stays disabled until the record has what it needs; the description says what.
      description={explainUnavailableStatus(patient, patient.status)}
      inputWrapperOrder={["label", "input", "description"]}
      inputContainer={(input) => (
        <Box w={220} mb={4}>
          {input}
        </Box>
      )}
      data={statusOptions(patient, patient.status)}
      value={patient.status}
      onChange={(value) =>
        value && value !== patient.status && changeStatus(value as PatientStatus)
      }
      allowDeselect={false}
      disabled={statusChange.isPending}
    />
  );
}

/** Why there is no Delete button, in the same words the API uses when it refuses a delete. */
function KeptRecordNote({ patient }: { patient: Patient }) {
  const decision = decideDelete(patient);
  if (decision.allowed) return null;

  return (
    <Text size="sm" c="dimmed" mt="xs">
      {decision.reason}
    </Text>
  );
}

/** The current status, the control that changes it, and what the status means. */
function StatusSection({ patient }: { patient: Patient }) {
  return (
    <Section title={FIELD_LABELS.status}>
      <StatusSelect patient={patient} />
      <Text size="sm" c="dimmed" mt="sm">
        {STATUS_DESCRIPTIONS[patient.status]}
      </Text>
      <KeptRecordNote patient={patient} />
    </Section>
  );
}

function PatientDetails({ patient }: { patient: Patient }) {
  const { address } = patient;
  const addressLines = formatAddressLines(address);
  const stateName = US_STATES.find((state) => state.code === address.state)?.name;
  const dateOfBirth = formatDateOfBirth(patient.dateOfBirth);
  const age = formatAge(patient.dateOfBirth);

  return (
    <Stack>
      <MissingDetailsAlert patient={patient} />

      <SimpleGrid cols={{ base: 1, md: 2 }}>
        <Section title="Personal details">
          <SimpleGrid cols={{ base: 1, xs: 3 }} component="dl" m={0}>
            <Detail term={FIELD_LABELS.firstName}>{patient.firstName}</Detail>
            <Detail term={FIELD_LABELS.middleName}>
              {patient.middleName ?? <NotRecorded inherit>None</NotRecorded>}
            </Detail>
            <Detail term={FIELD_LABELS.lastName}>{patient.lastName}</Detail>
          </SimpleGrid>
          <SimpleGrid cols={{ base: 1, xs: 3 }} component="dl" m={0} mt="md">
            <Detail term={FIELD_LABELS.dateOfBirth}>
              {dateOfBirth ?? <NotRecorded inherit />}
            </Detail>
            {/* Age only means something once there is a date of birth. */}
            {age && <Detail term="Age">{age}</Detail>}
          </SimpleGrid>
        </Section>

        <Section title={FIELD_LABELS.address}>
          {addressLines.length > 0 ? (
            <Text component="address" fs="normal" fw={500} className="long-text">
              {addressLines.map((line, index) => (
                <span key={index}>
                  {index > 0 && <br />}
                  {line}
                </span>
              ))}
              {stateName && <VisuallyHidden> ({stateName})</VisuallyHidden>}
            </Text>
          ) : (
            <Text c="dimmed">No address recorded yet.</Text>
          )}
        </Section>
      </SimpleGrid>

      <StatusSection patient={patient} />

      <Text size="sm" c="dimmed">
        Added {dateTimeFormat.format(new Date(patient.createdAt))}. Last updated{" "}
        {dateTimeFormat.format(new Date(patient.updatedAt))}.
      </Text>
    </Stack>
  );
}

export function PatientDetailPage() {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const { listPath, listReturn } = useListReturn();
  const deletePatient = useDeletePatient();
  // Once the patient is deleted, stop asking the API for it while the page closes.
  const patientQuery = usePatient(id, { enabled: !deletePatient.isSuccess });
  const [deleteDialogOpened, { open: openDeleteDialog, close: closeDeleteDialog }] =
    useDisclosure(false);

  useDocumentTitle(
    patientQuery.data
      ? `${formatFullName(patientQuery.data)} · Patient Records`
      : "Patient Records",
  );

  if (!patientQuery.isSuccess) return <PatientUnavailable query={patientQuery} />;
  const patient = patientQuery.data;
  const fullName = formatFullName(patient);

  const handleDelete = () =>
    deletePatient.mutate(patient.id, {
      onSuccess: () => {
        notifications.show({ color: "green", message: `${fullName} was deleted.` });
        navigate(listPath);
      },
      onError: (error) => {
        closeDeleteDialog();
        notifications.show({
          color: "red",
          title: "The patient was not deleted",
          message: describeError(error),
        });
      },
    });

  return (
    <>
      <PageHeader
        title={fullName}
        titleAside={<StatusBadge status={patient.status} size="lg" />}
        back={{ to: listPath, label: "All patients" }}
        actions={
          <>
            {/* Delete is the rare, destructive action, so it stays quieter than Edit. */}
            {decideDelete(patient).allowed && (
              <Button
                variant="subtle"
                color="red"
                // Mantine's light red text is 3.3:1 on white; red 9 is 5.5:1.
                c="red.9"
                leftSection={<IconTrash size={16} aria-hidden />}
                onClick={openDeleteDialog}
              >
                Delete
              </Button>
            )}
            <Button
              component={Link}
              to={`/patients/${patient.id}/edit`}
              state={listReturn}
              leftSection={<IconPencil size={16} aria-hidden />}
            >
              Edit
            </Button>
          </>
        }
      />
      <PatientDetails patient={patient} />

      <ConfirmDialog
        opened={deleteDialogOpened}
        title={`Delete ${fullName}?`}
        confirmLabel="Delete patient"
        cancelLabel="Keep patient"
        loading={deletePatient.isPending}
        onConfirm={handleDelete}
        onClose={closeDeleteDialog}
      >
        <Text size="sm">
          This permanently removes the inquiry. Use it for duplicates and junk submissions. It
          cannot be undone.
        </Text>
      </ConfirmDialog>
    </>
  );
}
