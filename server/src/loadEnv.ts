import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

/** Reads the optional `.env` at the repository root. A variable already set in the shell wins. */
const envFile = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../.env");
if (fs.existsSync(envFile)) process.loadEnvFile(envFile);
