import fs from "node:fs";
import path from "node:path";
import express, { type Express } from "express";
import { isDatabaseReachable, type Db } from "./db/pool.js";
import { apiNotFoundHandler, errorHandler } from "./http/errors.js";
import { PatientRepository } from "./patients/patientRepository.js";
import { createPatientRouter } from "./patients/patientRoutes.js";
import { createPatientService } from "./patients/patientService.js";
import { createZipCodeRouter } from "./zipCodes/zipCodeRoutes.js";

interface AppOptions {
  db: Db;
  /** Folder holding the built web client. When it exists, the API serves it too. */
  clientDist?: string;
}

/**
 * Builds the Express app without starting it, so tests can drive it in memory
 * against the test database.
 */
export function createApp({ db, clientDist }: AppOptions): Express {
  const app = express();
  app.disable("x-powered-by");
  app.use(express.json({ limit: "10kb" }));

  const api = express.Router();
  api.get("/health", async (_req, res) => {
    if (await isDatabaseReachable(db)) res.json({ status: "ok" });
    else res.status(503).json({ status: "unavailable" });
  });
  const patientService = createPatientService(new PatientRepository(db));
  api.use("/patients", createPatientRouter(patientService));
  api.use("/zip-codes", createZipCodeRouter());
  api.use(apiNotFoundHandler);
  app.use("/api", api);

  // The client and API share one origin (the Vite proxy in development, this
  // static handler in production), so no CORS headers are needed or sent.
  if (clientDist && fs.existsSync(clientDist)) {
    app.use(express.static(clientDist));
    // Let the single-page app handle its own routes such as /patients/123.
    app.get("/{*path}", (_req, res) => {
      res.sendFile(path.join(clientDist, "index.html"));
    });
  }

  app.use(errorHandler);
  return app;
}
