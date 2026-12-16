import pg from "pg";

export type Db = pg.Pool;
export type DbClient = pg.PoolClient;

/**
 * By default node-postgres turns a DATE column into a JavaScript Date at local
 * midnight. Serialising that to JSON converts it to UTC and can move a
 * birthday back a day. Returning the column as the plain "YYYY-MM-DD" text
 * Postgres sends keeps a date of birth a calendar date from end to end.
 */
const types = {
  getTypeParser: ((oid: number, format?: "text" | "binary") =>
    oid === pg.types.builtins.DATE
      ? (value: string) => value
      : pg.types.getTypeParser(oid, format)) as typeof pg.types.getTypeParser,
};

export function createPool(connectionString: string): Db {
  return new pg.Pool({ connectionString, types });
}

/**
 * Runs `work` in a transaction: every statement is committed together, or none
 * is. When it fails, the caller gets the error that made it fail, even if the
 * rollback fails too.
 */
export async function withTransaction<T>(
  db: Db,
  work: (client: DbClient) => Promise<T>,
): Promise<T> {
  const client = await db.connect();
  let isBroken = false;
  try {
    await client.query("BEGIN");
    const result = await work(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {
      isBroken = true;
    });
    throw error;
  } finally {
    // A connection that could not roll back may still be inside the transaction: close it for good.
    client.release(isBroken);
  }
}

/** True when the database answers a trivial query. Used by the health check. */
export async function isDatabaseReachable(db: Db): Promise<boolean> {
  try {
    await db.query("SELECT 1");
    return true;
  } catch {
    return false;
  }
}
