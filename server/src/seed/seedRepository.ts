import type { PatientInput } from "@patient-records/shared";
import { withTransaction, type Db } from "../db/pool.js";
import { insertPatient, type CareMark } from "../patients/patientRepository.js";

/** Only seeding sets the creation time, so fictional patients look added over recent weeks. */
export interface SeedPatient {
  input: PatientInput & CareMark;
  createdAt: Date;
}

/**
 * The SQL only seeding needs, including emptying the table. It is kept apart from
 * `PatientRepository` so that nothing handling a request holds an object that can do that.
 */
export class SeedRepository {
  constructor(private readonly db: Db) {}

  async count(): Promise<number> {
    const result = await this.db.query<{ total: number }>(
      "SELECT count(*)::int AS total FROM patients",
    );
    return result.rows[0]?.total ?? 0;
  }

  /** Inserts many patients in one transaction: all of them are stored, or none. */
  async createMany(patients: SeedPatient[]): Promise<void> {
    await withTransaction(this.db, async (client) => {
      for (const { input, createdAt } of patients) await insertPatient(client, input, createdAt);
    });
  }

  async deleteAll(): Promise<void> {
    await this.db.query("TRUNCATE patients CASCADE");
  }
}
