import { Alert, Button, Center, Group, Loader, Stack, Text, Title } from "@mantine/core";
import type { Patient } from "@patient-records/shared";
import { IconAlertCircle } from "@tabler/icons-react";
import type { UseQueryResult } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { ApiError } from "../api/http";

function LoadingState({ label }: { label: string }) {
  return (
    <Center py="xl" role="status" aria-live="polite">
      <Group gap="sm">
        <Loader size="sm" />
        <Text c="dimmed">{label}</Text>
      </Group>
    </Center>
  );
}

interface ErrorStateProps {
  title: string;
  message: string;
  onRetry?: () => void;
}

export function ErrorState({ title, message, onRetry }: ErrorStateProps) {
  return (
    <Alert color="red" title={title} icon={<IconAlertCircle />} role="alert">
      <Stack gap="sm" align="flex-start">
        <Text size="sm">{message}</Text>
        {onRetry && (
          <Button variant="light" color="red" size="xs" onClick={onRetry}>
            Try again
          </Button>
        )}
      </Stack>
    </Alert>
  );
}

interface EmptyStateProps {
  title: string;
  message: string;
  action?: ReactNode;
}

export function EmptyState({ title, message, action }: EmptyStateProps) {
  return (
    <Stack align="center" gap="xs" py={48}>
      <Title order={2} size="h4">
        {title}
      </Title>
      <Text c="dimmed" ta="center" maw={420}>
        {message}
      </Text>
      {action && <Group mt="sm">{action}</Group>}
    </Stack>
  );
}

function PatientNotFound() {
  return (
    <EmptyState
      title="Patient not found"
      message="This patient does not exist or has been deleted."
      action={
        <Button component={Link} to="/patients" variant="light">
          Back to all patients
        </Button>
      }
    />
  );
}

/** What a patient's page shows until it has the patient: loading, not found, or an error to retry. */
export function PatientUnavailable({ query }: { query: UseQueryResult<Patient> }) {
  if (!query.isError) return <LoadingState label="Loading patient" />;
  if (query.error instanceof ApiError && query.error.isNotFound) return <PatientNotFound />;

  return (
    <ErrorState
      title="Could not load this patient"
      message={query.error.message}
      onRetry={() => void query.refetch()}
    />
  );
}
