import {
  Anchor,
  Button,
  CloseButton,
  Group,
  Pagination,
  Paper,
  SegmentedControl,
  Select,
  Skeleton,
  Table,
  Text,
  TextInput,
  UnstyledButton,
  VisuallyHidden,
} from "@mantine/core";
import { useDebouncedCallback, useDocumentTitle } from "@mantine/hooks";
import {
  IconArrowDown,
  IconArrowUp,
  IconArrowsSort,
  IconPlus,
  IconSearch,
} from "@tabler/icons-react";
import { useCallback, useEffect, useState } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import {
  FIELD_LABELS,
  formatListName,
  PATIENT_STATUSES,
  readPatientListQuery,
  type Patient,
  type PatientListQuery,
  type PatientSortField,
  type PatientStatus,
  type SortOrder,
} from "@patient-records/shared";
import { usePatientList } from "../api/patients";
import type { ListReturn } from "../listReturn";
import { PageHeader } from "../components/PageHeader";
import { MissingDetailsNote } from "../components/MissingDetails";
import { NotRecorded } from "../components/NotRecorded";
import { EmptyState, ErrorState } from "../components/PageStates";
import { StatusBadge } from "../components/StatusBadge";
import { formatAddedAgo, formatAge, formatDateOfBirth, formatLocation } from "../patientDisplay";

const ALL_STATUSES = "All";
const STATUS_FILTER_OPTIONS = [ALL_STATUSES, ...PATIENT_STATUSES];

/**
 * Each status filter with how many patients matching the search it would
 * show. The counts come with the list, so they are unknown only before the
 * first page arrives.
 */
function statusFilterCounts(statusCounts: Record<PatientStatus, number> | undefined) {
  const all = statusCounts && Object.values(statusCounts).reduce((sum, count) => sum + count, 0);
  return STATUS_FILTER_OPTIONS.map((value) => ({
    value,
    count: value === ALL_STATUSES ? all : statusCounts?.[value as PatientStatus],
  }));
}

function StatusFilterLabel({ value, count }: { value: string; count: number | undefined }) {
  return (
    <>
      {value}
      {count !== undefined && (
        <>
          {" "}
          <Text span size="xs" c="dimmed" ml={2}>
            {count}
          </Text>
        </>
      )}
    </>
  );
}

/**
 * The search, filter, sort and page live in the URL, so a view can be
 * bookmarked or shared and the Back button returns to the same list.
 */
function useListParams() {
  const [searchParams, setSearchParams] = useSearchParams();

  // The shared reader applies the API's own defaults and drops values the API would reject.
  const params: PatientListQuery = readPatientListQuery({
    search: searchParams.get("q"),
    status: searchParams.get("status"),
    sort: searchParams.get("sort"),
    order: searchParams.get("order"),
    page: searchParams.get("page"),
  });

  /** Changes some values. Anything other than paging goes back to the first page. */
  const update = useCallback(
    (changes: Record<string, string | null>) => {
      setSearchParams(
        (current) => {
          const next = new URLSearchParams(current);
          if (!("page" in changes)) next.delete("page");
          for (const [key, value] of Object.entries(changes)) {
            if (value) next.set(key, value);
            else next.delete(key);
          }
          return next;
        },
        { replace: true },
      );
    },
    [setSearchParams],
  );

  return { params, update };
}

interface SortableHeaderProps {
  field: PatientSortField;
  label: string;
  sort: PatientSortField;
  order: SortOrder;
  onSort: (field: PatientSortField) => void;
}

function SortableHeader({ field, label, sort, order, onSort }: SortableHeaderProps) {
  const isActive = sort === field;
  const SortIcon = !isActive ? IconArrowsSort : order === "asc" ? IconArrowUp : IconArrowDown;

  return (
    <Table.Th aria-sort={isActive ? (order === "asc" ? "ascending" : "descending") : "none"}>
      <UnstyledButton className="sort-button" onClick={() => onSort(field)}>
        {label}
        <SortIcon size={14} aria-hidden opacity={isActive ? 1 : 0.45} />
        <VisuallyHidden>
          {isActive && order === "asc" ? ", sort descending" : ", sort ascending"}
        </VisuallyHidden>
      </UnstyledButton>
    </Table.Th>
  );
}

function PatientRow({ patient, listReturn }: { patient: Patient; listReturn: ListReturn }) {
  const navigate = useNavigate();
  const path = `/patients/${patient.id}`;
  const dateOfBirth = formatDateOfBirth(patient.dateOfBirth);
  const age = formatAge(patient.dateOfBirth);
  const location = formatLocation(patient.address);

  return (
    // Clicking anywhere on the row opens the patient; the name is the link for keyboards.
    <Table.Tr className="patient-row" onClick={() => navigate(path, { state: listReturn })}>
      <Table.Td className="patient-name-cell">
        <Anchor
          component={Link}
          to={path}
          state={listReturn}
          fw={600}
          onClick={(event) => event.stopPropagation()}
        >
          {formatListName(patient)}
        </Anchor>
        <MissingDetailsNote patient={patient} />
      </Table.Td>
      <Table.Td>
        {dateOfBirth ? (
          <>
            {dateOfBirth}
            <Text span c="dimmed" size="sm">
              {" "}
              · {age}
            </Text>
          </>
        ) : (
          <NotRecorded size="sm" />
        )}
      </Table.Td>
      <Table.Td>
        <StatusBadge status={patient.status} />
      </Table.Td>
      <Table.Td className="patient-location-cell">{location ?? <NotRecorded size="sm" />}</Table.Td>
      <Table.Td>
        <Text span size="sm" title={new Date(patient.createdAt).toLocaleString()}>
          {formatAddedAgo(patient.createdAt)}
        </Text>
      </Table.Td>
    </Table.Tr>
  );
}

function SkeletonRows() {
  return Array.from({ length: 6 }, (_, row) => (
    <Table.Tr key={row}>
      {Array.from({ length: 5 }, (_, cell) => (
        <Table.Td key={cell}>
          <Skeleton height={14} my={6} width={cell === 0 ? "70%" : "50%"} />
        </Table.Td>
      ))}
    </Table.Tr>
  ));
}

export function PatientListPage() {
  useDocumentTitle("Patients · Patient Records");

  const { params, update } = useListParams();
  // Passed to every page opened from here, so its "All patients" link returns to this view.
  const listReturn: ListReturn = { listSearch: useLocation().search };
  const { data, isPending, isError, error, isPlaceholderData, refetch } = usePatientList(params);

  // The box updates on every keystroke; the URL (and so the request) waits for a pause.
  const [searchText, setSearchText] = useState(params.search);
  const commitSearch = useDebouncedCallback((value: string) => update({ q: value.trim() }), 300);
  useEffect(() => setSearchText(params.search), [params.search]);

  const handleSearchChange = (value: string) => {
    setSearchText(value);
    commitSearch(value);
  };

  const handleSort = (field: PatientSortField) => {
    const nextOrder = params.sort === field && params.order === "asc" ? "desc" : "asc";
    update({ sort: field, order: nextOrder });
  };

  const handleStatusChange = (value: string | null) =>
    update({ status: value && value !== ALL_STATUSES ? value : null });

  const total = data?.total ?? 0;
  const pageCount = Math.max(1, Math.ceil(total / params.pageSize));
  const firstShown = total === 0 ? 0 : (params.page - 1) * params.pageSize + 1;
  const lastShown = Math.min(params.page * params.pageSize, total);
  const hasFilters = params.search !== "" || params.status !== undefined;
  const statusValue = params.status ?? ALL_STATUSES;
  const filterCounts = statusFilterCounts(data?.statusCounts);

  // A page past the end (after a delete, or a hand-edited URL) falls back to the last page.
  const isPastTheEnd = data !== undefined && params.page > pageCount;
  useEffect(() => {
    if (isPastTheEnd) update({ page: String(pageCount) });
  }, [isPastTheEnd, pageCount, update]);

  const sortProps = { sort: params.sort, order: params.order, onSort: handleSort };

  return (
    <>
      <PageHeader
        title="Patients"
        actions={
          <Button
            component={Link}
            to="/patients/new"
            state={listReturn}
            leftSection={<IconPlus size={16} aria-hidden />}
          >
            Add patient
          </Button>
        }
      />

      <Paper withBorder>
        <Group p="md" gap="md" justify="space-between">
          <TextInput
            aria-label="Search patients by name"
            placeholder="Search by name"
            leftSection={<IconSearch size={16} aria-hidden />}
            rightSection={
              searchText && (
                <CloseButton aria-label="Clear search" onClick={() => handleSearchChange("")} />
              )
            }
            value={searchText}
            onChange={(event) => handleSearchChange(event.currentTarget.value)}
            w={{ base: "100%", sm: 300 }}
          />
          <SegmentedControl
            aria-label="Filter by status"
            data={filterCounts.map(({ value, count }) => ({
              value,
              label: <StatusFilterLabel value={value} count={count} />,
            }))}
            value={statusValue}
            onChange={handleStatusChange}
            visibleFrom="sm"
          />
          <Select
            aria-label="Filter by status"
            data={filterCounts.map(({ value, count }) => ({
              value,
              label: count === undefined ? value : `${value} (${count})`,
            }))}
            value={statusValue}
            onChange={handleStatusChange}
            allowDeselect={false}
            hiddenFrom="sm"
            w="100%"
          />
        </Group>

        {isError ? (
          <ErrorState
            title="Could not load patients"
            message={error.message}
            onRetry={() => void refetch()}
          />
        ) : !isPending && total === 0 ? (
          hasFilters ? (
            <EmptyState
              title="No patients match"
              message="Try a different name or status."
              action={
                <Button variant="light" onClick={() => update({ q: null, status: null })}>
                  Clear search and filter
                </Button>
              }
            />
          ) : (
            <EmptyState
              title="No patients yet"
              message="Patients you add will appear here."
              action={
                <Button component={Link} to="/patients/new">
                  Add the first patient
                </Button>
              }
            />
          )
        ) : (
          <Table.ScrollContainer minWidth={760}>
            <Table
              verticalSpacing="sm"
              horizontalSpacing="md"
              highlightOnHover
              style={{ whiteSpace: "nowrap", opacity: isPlaceholderData ? 0.6 : 1 }}
              aria-busy={isPending || isPlaceholderData}
            >
              <Table.Thead>
                <Table.Tr>
                  <SortableHeader field="lastName" label="Name" {...sortProps} />
                  <SortableHeader
                    field="dateOfBirth"
                    label={FIELD_LABELS.dateOfBirth}
                    {...sortProps}
                  />
                  <SortableHeader field="status" label={FIELD_LABELS.status} {...sortProps} />
                  <Table.Th>Location</Table.Th>
                  <SortableHeader field="createdAt" label="Added" {...sortProps} />
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {isPending ? (
                  <SkeletonRows />
                ) : (
                  data.data.map((patient) => (
                    <PatientRow key={patient.id} patient={patient} listReturn={listReturn} />
                  ))
                )}
              </Table.Tbody>
            </Table>
          </Table.ScrollContainer>
        )}

        {total > 0 && (
          <Group
            justify="space-between"
            p="md"
            style={{ borderTop: "1px solid var(--mantine-color-gray-3)" }}
          >
            <Text size="sm" c="dimmed" role="status" aria-live="polite">
              Showing {firstShown} to {lastShown} of {total} {total === 1 ? "patient" : "patients"}
            </Text>
            {pageCount > 1 && (
              <Pagination
                total={pageCount}
                value={params.page}
                onChange={(page) => update({ page: String(page) })}
                size="sm"
                getControlProps={(control) => ({ "aria-label": `${control} page` })}
                getItemProps={(page) => ({ "aria-label": `Page ${page}` })}
              />
            )}
          </Group>
        )}
      </Paper>
    </>
  );
}
