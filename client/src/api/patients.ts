import {
  keepPreviousData,
  replaceEqualDeep,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import {
  type DuplicateCheck,
  type DuplicateCheckResponse,
  type Patient,
  type PatientInput,
  type PatientListQuery,
  type PatientListResponse,
  type PatientStatus,
  type PatientUpdate,
} from "@patient-records/shared";
import { request } from "./http";

const BASE = "/api/patients";

function toQueryString(params: PatientListQuery): string {
  const query = new URLSearchParams();
  if (params.search) query.set("search", params.search);
  if (params.status) query.set("status", params.status);
  query.set("sort", params.sort);
  query.set("order", params.order);
  query.set("page", String(params.page));
  query.set("pageSize", String(params.pageSize));
  return query.toString();
}

const patientApi = {
  list: (params: PatientListQuery) =>
    request<PatientListResponse>(`${BASE}?${toQueryString(params)}`),
  get: (id: string) => request<Patient>(`${BASE}/${id}`),
  create: (input: PatientInput) =>
    request<Patient>(BASE, { method: "POST", body: JSON.stringify(input) }),
  /** Replaces the whole record, as the edit form does. */
  update: (id: string, input: PatientUpdate) =>
    request<Patient>(`${BASE}/${id}`, { method: "PUT", body: JSON.stringify(input) }),
  changeStatus: (id: string, status: PatientStatus) =>
    request<Patient>(`${BASE}/${id}`, { method: "PATCH", body: JSON.stringify({ status }) }),
  remove: (id: string) => request<void>(`${BASE}/${id}`, { method: "DELETE" }),
};

/** Existing patients with the same name and date of birth, for the warning before a save. */
export function findPossibleDuplicates(check: DuplicateCheck) {
  return request<DuplicateCheckResponse>(`${BASE}/duplicate-check`, {
    method: "POST",
    body: JSON.stringify(check),
  });
}

/** Cache keys. Every list starts with `lists`, so one call can refresh them all. */
const patientKeys = {
  lists: ["patients", "list"] as const,
  list: (params: PatientListQuery) => ["patients", "list", params] as const,
  detail: (id: string) => ["patients", "detail", id] as const,
};

export function usePatientList(params: PatientListQuery) {
  return useQuery({
    queryKey: patientKeys.list(params),
    queryFn: () => patientApi.list(params),
    // Keep showing the current page while the next page or search result loads.
    placeholderData: keepPreviousData,
  });
}

/**
 * Keeps the newer of two copies of a patient. A request that was already on
 * its way when the patient was saved can answer afterwards, with the record as
 * it was before. The version only ever goes up, so the older copy is dropped.
 */
function keepNewerVersion(cached: unknown, fetched: unknown): unknown {
  const current = cached as Patient | undefined;
  const incoming = fetched as Patient;
  if (current && current.id === incoming.id && current.version > incoming.version) return current;
  return replaceEqualDeep(cached, fetched);
}

export function usePatient(id: string, { enabled = true } = {}) {
  return useQuery({
    queryKey: patientKeys.detail(id),
    queryFn: () => patientApi.get(id),
    enabled,
    structuralSharing: keepNewerVersion,
  });
}

/** A mutation that saves a patient: the answer becomes the cached record, and the lists reload. */
function useSavePatient<Input>(save: (input: Input) => Promise<Patient>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: save,
    onSuccess: (patient) => {
      queryClient.setQueryData(patientKeys.detail(patient.id), patient);
      return queryClient.invalidateQueries({ queryKey: patientKeys.lists });
    },
  });
}

export function useCreatePatient() {
  return useSavePatient(patientApi.create);
}

export function useUpdatePatient(id: string) {
  return useSavePatient((input: PatientUpdate) => patientApi.update(id, input));
}

/** Sends only what changed, so a quick status change cannot overwrite other fields. */
export function useChangePatientStatus(id: string) {
  return useSavePatient((status: PatientStatus) => patientApi.changeStatus(id, status));
}

export function useDeletePatient() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: patientApi.remove,
    onSuccess: (_result, id) => {
      queryClient.removeQueries({ queryKey: patientKeys.detail(id) });
      return queryClient.invalidateQueries({ queryKey: patientKeys.lists });
    },
  });
}
