import { z } from "zod";
import type { Patient } from "./patient.js";
import { PATIENT_STATUSES, type PatientStatus } from "./status.js";

export const PATIENT_SORT_FIELDS = [
  "lastName",
  "dateOfBirth",
  "status",
  "createdAt",
  "updatedAt",
] as const;
export type PatientSortField = (typeof PATIENT_SORT_FIELDS)[number];

export const SORT_ORDERS = ["asc", "desc"] as const;
export type SortOrder = (typeof SORT_ORDERS)[number];

export const DEFAULT_PAGE_SIZE = 25;
export const MAX_PAGE_SIZE = 100;
/** Words past this many in a search are ignored. */
export const MAX_SEARCH_WORDS = 5;

/** Query string accepted by `GET /api/patients`. Values arrive as strings, so numbers are coerced. */
export const patientListQuerySchema = z.object({
  search: z.string().trim().max(100, "Search must be 100 characters or fewer.").default(""),
  status: z.enum(PATIENT_STATUSES, { error: "Unknown status." }).optional(),
  sort: z.enum(PATIENT_SORT_FIELDS, { error: "Unknown sort field." }).default("lastName"),
  order: z.enum(SORT_ORDERS, { error: "Order must be asc or desc." }).default("asc"),
  page: z.coerce
    .number({ error: "Page must be a number." })
    .int("Page must be a whole number.")
    .min(1, "Page must be 1 or higher.")
    .default(1),
  pageSize: z.coerce
    .number({ error: "Page size must be a number." })
    .int("Page size must be a whole number.")
    .min(1, "Page size must be 1 or higher.")
    .max(MAX_PAGE_SIZE, `Page size must be ${MAX_PAGE_SIZE} or lower.`)
    .default(DEFAULT_PAGE_SIZE),
});

export type PatientListQuery = z.output<typeof patientListQuerySchema>;

/**
 * Reads list options from loose input such as the web app's URL. The API
 * rejects a bad value; this drops it and uses that option's default instead,
 * so a stale or hand-edited link still opens the list. Defaults and allowed
 * values come from `patientListQuerySchema`, so the two cannot drift apart.
 */
export function readPatientListQuery(
  input: Partial<Record<keyof PatientListQuery, string | null>>,
): PatientListQuery {
  const query: Record<string, unknown> = {};
  for (const [key, schema] of Object.entries(patientListQuerySchema.shape)) {
    const parsed = schema.safeParse(input[key as keyof PatientListQuery] ?? undefined);
    query[key] = parsed.success ? parsed.data : schema.parse(undefined);
  }
  return query as PatientListQuery;
}

export interface PatientListResponse {
  data: Patient[];
  page: number;
  pageSize: number;
  /** Number of patients matching the search and filter across all pages. */
  total: number;
  /**
   * Patients per status that match the search, ignoring the status filter, so
   * the filter can show how many each choice would list. Every status is present.
   */
  statusCounts: Record<PatientStatus, number>;
}
