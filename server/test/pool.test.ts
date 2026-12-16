import { expect, it, vi } from "vitest";
import { withTransaction, type Db } from "../src/db/pool.js";

/** A pool with one connection, where each statement in `failing` is refused. */
function poolWhere(failing: Record<string, Error>) {
  const release = vi.fn();
  const query = vi.fn(async (sql: string) => {
    if (failing[sql]) throw failing[sql];
  });
  return { db: { connect: async () => ({ query, release }) } as unknown as Db, query, release };
}

const original = new Error("the statement that failed");
const failingWork = () => Promise.reject(original);

it("rolls back, passes the error on and keeps the connection", async () => {
  const { db, query, release } = poolWhere({});

  await expect(withTransaction(db, failingWork)).rejects.toBe(original);

  expect(query.mock.calls.flat()).toEqual(["BEGIN", "ROLLBACK"]);
  expect(release).toHaveBeenCalledExactlyOnceWith(false);
});

it("still passes on the original error when the rollback fails, and closes the connection", async () => {
  const { db, release } = poolWhere({ ROLLBACK: new Error("connection lost") });

  await expect(withTransaction(db, failingWork)).rejects.toBe(original);

  expect(release).toHaveBeenCalledExactlyOnceWith(true);
});
