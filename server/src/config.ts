import "./loadEnv.js";
import path from "node:path";
import { fileURLToPath } from "node:url";

const serverRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const isProduction = process.env.NODE_ENV === "production";

/** The database from docker-compose.yml. */
const LOCAL_DATABASE_URL = "postgres://patients:patients@localhost:5432/patients";

// `||`, not `??`: a variable left blank in .env counts as not set. Hosts often provide
// DATABASE_URL themselves, so it wins over the two named ones.
const configuredDatabaseUrl =
  process.env.DATABASE_URL ||
  (isProduction ? process.env.DATABASE_URL_PROD : process.env.DATABASE_URL_DEV);

/**
 * Runtime settings. Every value has a default that matches docker-compose.yml,
 * so the app runs with no configuration.
 */
export const config = {
  port: Number(process.env.PORT || 3001),
  databaseUrl: configuredDatabaseUrl || LOCAL_DATABASE_URL,
  /** The database of `npm run dev`, unless DATABASE_URL replaces it. */
  developmentDatabaseUrl: process.env.DATABASE_URL_DEV || LOCAL_DATABASE_URL,
  migrationsDir: path.join(serverRoot, "migrations"),
  /** Built web client, served by the API in production so both share one origin. */
  clientDist: path.resolve(serverRoot, "..", "client", "dist"),
  isProduction,
  /**
   * Whether a new database is filled with fictional patients when the app first
   * creates its tables. A production database someone configured never is, unless
   * they ask for it.
   */
  seedDemoData: process.env.SEED_DEMO_DATA
    ? process.env.SEED_DEMO_DATA === "true"
    : !isProduction || !configuredDatabaseUrl,
} as const;
