/**
 * Checks made before anything empties a database. They compare addresses, so
 * they cannot tell that two different host names reach the same server.
 */
type Env = Record<string, string | undefined>;

/** "localhost:5432/patients": which database a URL names, whoever signs in. */
export function databaseAddress(url: string): string {
  const { hostname, port, pathname } = new URL(url);
  const host = ["127.0.0.1", "[::1]"].includes(hostname) ? "localhost" : hostname;
  return `${host}:${port || "5432"}${pathname}`;
}

const isSameDatabase = (a: string, b: string | undefined) =>
  Boolean(b) && databaseAddress(a) === databaseAddress(b!);

/** Why `npm run seed` must not empty `url`, or null when it is the development database. */
export function whyNotReset(url: string, env: Env): string | null {
  if (env.NODE_ENV === "production") return "NODE_ENV is production.";
  if (env.DATABASE_URL) {
    return "DATABASE_URL is set, and it may be a production database. Unset it, and name the development database in DATABASE_URL_DEV.";
  }
  if (isSameDatabase(url, env.DATABASE_URL_PROD)) {
    return "DATABASE_URL_DEV and DATABASE_URL_PROD are the same database.";
  }
  return null;
}

/** Why the tests, which empty their database all the time, must not use `url`, or null. */
export function whyNotTestDatabase(url: string, developmentUrl: string, env: Env): string | null {
  if (isSameDatabase(url, developmentUrl)) return "It is the development database.";
  if (isSameDatabase(url, env.DATABASE_URL_PROD)) return "It is the production database.";
  const name = new URL(url).pathname.slice(1);
  if (!/(^|[_-])test($|[_-])/.test(name)) {
    return `Its name, "${name}", must contain the word "test", as in patients_test.`;
  }
  return null;
}
