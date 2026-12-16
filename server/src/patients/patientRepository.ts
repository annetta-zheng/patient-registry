import {
  MAX_SEARCH_WORDS,
  PATIENT_STATUSES,
  type Address,
  type Patient,
  type PatientInput,
  type PatientListQuery,
  type PatientListResponse,
  type PatientSortField,
  type PatientStatus,
  type SortOrder,
  type UsStateCode,
} from "@patient-records/shared";
import { withTransaction, type Db, type DbClient } from "../db/pool.js";

/** A patient joined to its address, exactly as the query returns it. */
interface PatientRow {
  id: string;
  version: number;
  first_name: string;
  middle_name: string | null;
  last_name: string;
  /** "YYYY-MM-DD" (see the DATE parser in db/pool.ts), or null when not recorded yet. */
  date_of_birth: string | null;
  status: PatientStatus;
  has_been_active: boolean;
  /** The address columns are all null when the patient has no address row. */
  line1: string | null;
  line2: string | null;
  city: string | null;
  state: UsStateCode | null;
  postal_code: string | null;
  created_at: Date;
  updated_at: Date;
}

/** The address is optional, so it is a LEFT JOIN: a patient without one is still listed. */
const SELECT_PATIENT = `
  SELECT p.id, p.version, p.first_name, p.middle_name, p.last_name, p.date_of_birth, p.status,
         p.has_been_active,
         a.line1, a.line2, a.city, a.state, a.postal_code,
         p.created_at, p.updated_at
  FROM patients p
  LEFT JOIN addresses a ON a.patient_id = p.id
`;

function toPatient(row: PatientRow): Patient {
  return {
    id: row.id,
    version: row.version,
    firstName: row.first_name,
    middleName: row.middle_name,
    lastName: row.last_name,
    dateOfBirth: row.date_of_birth,
    status: row.status,
    hasBeenActive: row.has_been_active,
    address: {
      line1: row.line1,
      line2: row.line2,
      city: row.city,
      state: row.state,
      postalCode: row.postal_code,
    },
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
  };
}

const isEmptyAddress = (address: Address) =>
  Object.values(address).every((value) => value === null);

/**
 * ORDER BY clauses come from this fixed map and never from user input, so the
 * sort parameter cannot be used for SQL injection. Every order ends with last
 * name, first name and id, so paging is stable while the result set is unchanged.
 */
function orderBy(sort: PatientSortField, order: SortOrder): string {
  const direction = order === "desc" ? "DESC" : "ASC";
  // The id is unique, so patients who tie on everything else still have a fixed order.
  const tiebreak = "lower(p.last_name), lower(p.first_name), p.id";

  switch (sort) {
    case "lastName":
      return `lower(p.last_name) ${direction}, lower(p.first_name) ${direction}, p.id`;
    case "dateOfBirth":
      // Patients without a date of birth go last whichever way the list is sorted.
      return `p.date_of_birth ${direction} NULLS LAST, ${tiebreak}`;
    case "status":
      // An enum sorts in the order its values were declared: the patient journey.
      return `p.status ${direction}, ${tiebreak}`;
    case "createdAt":
      return `p.created_at ${direction}, ${tiebreak}`;
    case "updatedAt":
      return `p.updated_at ${direction}, ${tiebreak}`;
  }
}

/** Escapes LIKE wildcards so a search for "100%" looks for those characters. */
function toLikePattern(term: string): string {
  return `%${term.replace(/[\\%_]/g, (char) => `\\${char}`)}%`;
}

/** Stores the address, or removes the row when every part is empty. */
async function saveAddress(client: DbClient, patientId: string, address: Address): Promise<void> {
  if (isEmptyAddress(address)) {
    await client.query("DELETE FROM addresses WHERE patient_id = $1", [patientId]);
    return;
  }

  await client.query(
    `INSERT INTO addresses (patient_id, line1, line2, city, state, postal_code)
     VALUES ($1, $2, $3, $4, $5, $6)
     ON CONFLICT (patient_id) DO UPDATE
     SET line1 = excluded.line1, line2 = excluded.line2, city = excluded.city,
         state = excluded.state, postal_code = excluded.postal_code, updated_at = now()`,
    [patientId, address.line1, address.line2, address.city, address.state, address.postalCode],
  );
}

/**
 * What the service decides about a write and a client cannot send. True marks
 * the patient as having been Active; false leaves the stored value as it is,
 * because the mark is never removed.
 */
export interface CareMark {
  hasBeenActive: boolean;
}

/**
 * Inserts a patient and their address, and returns the new id. Call it in a
 * transaction. Only seeding passes `createdAt`; otherwise it is the current time.
 */
export async function insertPatient(
  client: DbClient,
  input: PatientInput & CareMark,
  createdAt?: Date,
): Promise<string> {
  const inserted = await client.query<{ id: string }>(
    `INSERT INTO patients
       (first_name, middle_name, last_name, date_of_birth, status, has_been_active,
        created_at, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6, coalesce($7, now()), coalesce($7, now()))
     RETURNING id`,
    [
      input.firstName,
      input.middleName,
      input.lastName,
      input.dateOfBirth,
      input.status,
      input.hasBeenActive,
      createdAt ?? null,
    ],
  );
  const id = inserted.rows[0]!.id;

  await saveAddress(client, id, input.address);
  return id;
}

/** Looks at the stored patient and says why a change must not be made, or null to let it through. */
type Refuse<R> = (current: Patient) => R | null;
/** The changed patient, the refusal, or null if the patient does not exist. */
type Changed<R> = { patient: Patient } | { refusal: R } | null;

/**
 * All SQL the app uses for patients lives here (seeding adds its own in
 * `seed/seedRepository.ts`). The rest of the app works with `Patient`
 * objects and does not know there are two tables behind them.
 */
export class PatientRepository {
  constructor(private readonly db: Db) {}

  /**
   * One page of patients matching the search and status filter, the total
   * across all pages, and how many match the search in each status.
   */
  async list(query: PatientListQuery): Promise<Omit<PatientListResponse, "page" | "pageSize">> {
    const params: (string | number)[] = [];
    const param = (value: string | number) => `$${params.push(value)}`;

    // Every word typed must match some part of the name: "maya oka" finds Maya Okafor, and so
    // does "Okafor, Maya E.", the way the list writes names. Commas and full stops only separate
    // words, so the initial is searched for as "E".
    const searchConditions = query.search
      .split(/[\s,.]+/)
      .filter(Boolean)
      .slice(0, MAX_SEARCH_WORDS)
      .map((term) => {
        const pattern = param(toLikePattern(term));
        return `(p.first_name ILIKE ${pattern} OR p.middle_name ILIKE ${pattern} OR p.last_name ILIKE ${pattern})`;
      });
    const searchParams = [...params];

    const conditions = query.status
      ? [...searchConditions, `p.status = ${param(query.status)}`]
      : searchConditions;
    const filterParams = [...params];

    const limit = param(query.pageSize);
    const offset = param((query.page - 1) * query.pageSize);

    const where = (parts: string[]) => (parts.length > 0 ? `WHERE ${parts.join(" AND ")}` : "");

    const [page, total, perStatus] = await Promise.all([
      this.db.query<PatientRow>(
        `${SELECT_PATIENT} ${where(conditions)}
         ORDER BY ${orderBy(query.sort, query.order)}
         LIMIT ${limit} OFFSET ${offset}`,
        params,
      ),
      this.db.query<{ total: number }>(
        `SELECT count(*)::int AS total FROM patients p ${where(conditions)}`,
        filterParams,
      ),
      // The status filter is left out here on purpose: the counts say what each filter would show.
      this.db.query<{ status: PatientStatus; total: number }>(
        `SELECT p.status, count(*)::int AS total FROM patients p ${where(searchConditions)}
         GROUP BY p.status`,
        searchParams,
      ),
    ]);

    const statusCounts = Object.fromEntries(
      PATIENT_STATUSES.map((status) => [status, 0]),
    ) as Record<PatientStatus, number>;
    for (const row of perStatus.rows) statusCounts[row.status] = row.total;

    return {
      data: page.rows.map(toPatient),
      total: total.rows[0]?.total ?? 0,
      statusCounts,
    };
  }

  async findById(id: string, client: Db | DbClient = this.db): Promise<Patient | null> {
    const result = await client.query<PatientRow>(`${SELECT_PATIENT} WHERE p.id = $1`, [id]);
    const row = result.rows[0];
    return row ? toPatient(row) : null;
  }

  /**
   * Patients with this first name, last name and date of birth, ignoring case,
   * oldest first. Names are stored tidied, so only case can differ.
   */
  async findPossibleDuplicates(check: {
    firstName: string;
    lastName: string;
    dateOfBirth: string;
    excludeId?: string;
  }): Promise<Patient[]> {
    const result = await this.db.query<PatientRow>(
      `${SELECT_PATIENT}
       WHERE lower(p.first_name) = lower($1) AND lower(p.last_name) = lower($2)
         AND p.date_of_birth = $3 AND ($4::uuid IS NULL OR p.id <> $4::uuid)
       ORDER BY p.created_at, p.id
       LIMIT 5`,
      [check.firstName, check.lastName, check.dateOfBirth, check.excludeId ?? null],
    );
    return result.rows.map(toPatient);
  }

  async create(input: PatientInput & CareMark): Promise<Patient> {
    return withTransaction(this.db, async (client) => {
      const id = await insertPatient(client, input);
      return (await this.findById(id, client))!;
    });
  }

  /** Replaces every editable field, unless `refuse` objects (see `changeUnlessRefused`). */
  async update<R>(
    id: string,
    input: PatientInput & CareMark,
    refuse: Refuse<R>,
  ): Promise<Changed<R>> {
    return this.changeUnlessRefused(id, refuse, async (client) => {
      await client.query(
        `UPDATE patients
         SET first_name = $2, middle_name = $3, last_name = $4,
             date_of_birth = $5, status = $6, has_been_active = has_been_active OR $7
         WHERE id = $1`,
        [
          id,
          input.firstName,
          input.middleName,
          input.lastName,
          input.dateOfBirth,
          input.status,
          input.hasBeenActive,
        ],
      );
      await saveAddress(client, id, input.address);
    });
  }

  /** Changes the status and no other field the client sends, unless `refuse` objects. */
  async updateStatus<R>(
    id: string,
    { status, hasBeenActive }: Pick<PatientInput, "status"> & CareMark,
    refuse: Refuse<R>,
  ): Promise<Changed<R>> {
    return this.changeUnlessRefused(id, refuse, async (client) => {
      await client.query(
        "UPDATE patients SET status = $2, has_been_active = has_been_active OR $3 WHERE id = $1",
        [id, status, hasBeenActive],
      );
    });
  }

  /**
   * Deletes the patient unless `refuse` objects. The row stays locked from the
   * read to the delete, so a change made meanwhile cannot slip past the rule.
   * Returns null if the patient does not exist. The address goes too (ON DELETE
   * CASCADE).
   */
  async delete<R>(
    id: string,
    refuse: Refuse<R>,
  ): Promise<{ deleted: true } | { refusal: R } | null> {
    return withTransaction(this.db, async (client) => {
      const current = await this.lockAndRead(id, client);
      if (!current) return null;

      const refusal = refuse(current);
      if (refusal) return { refusal };

      await client.query("DELETE FROM patients WHERE id = $1", [id]);
      return { deleted: true };
    });
  }

  /**
   * Shows `refuse` the patient as they are now and, if it has no objection,
   * runs `write`. The row stays locked from the read to the write, so the
   * answer cannot go out of date and an edit made meanwhile is not missed.
   * Every change to a stored patient goes through here, so this is the one
   * place that raises the version.
   */
  private async changeUnlessRefused<R>(
    id: string,
    refuse: Refuse<R>,
    write: (client: DbClient) => Promise<void>,
  ): Promise<Changed<R>> {
    return withTransaction(this.db, async (client) => {
      const current = await this.lockAndRead(id, client);
      if (!current) return null;

      const refusal = refuse(current);
      if (refusal) return { refusal };

      await write(client);
      await client.query(
        "UPDATE patients SET version = version + 1, updated_at = now() WHERE id = $1",
        [id],
      );
      return { patient: (await this.findById(id, client))! };
    });
  }

  /** The patient as stored, with the row locked until the transaction ends. */
  private async lockAndRead(id: string, client: DbClient): Promise<Patient | null> {
    // Lock first, read second: a join that had to wait for the lock could return the old address.
    await client.query("SELECT 1 FROM patients WHERE id = $1 FOR UPDATE", [id]);
    return this.findById(id, client);
  }
}
