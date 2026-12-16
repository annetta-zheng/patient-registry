import { Router } from "express";
import { conflict, notFound, outdatedVersion, validationError } from "../http/errors.js";
import { requireJsonObject } from "../http/validate.js";
import type { PatientService, Refusal } from "./patientService.js";

/**
 * HTTP for patients. Each handler passes the request to the service and turns
 * its result into a status code; the decisions are the service's.
 */

/** A refusal from the service, in the shared error format. */
function toHttpError(refusal: Refusal) {
  switch (refusal.outcome) {
    case "not-found":
      return notFound("Patient not found.");
    case "invalid":
      return validationError(refusal.fields, refusal.message);
    case "not-deletable":
      return conflict(refusal.reason);
    case "outdated":
      return outdatedVersion(refusal.reason);
  }
}

export function createPatientRouter(patientService: PatientService): Router {
  const router = Router();

  router.get("/", async (req, res) => {
    const result = await patientService.list(req.query);
    if (result.outcome !== "listed") throw toHttpError(result);
    res.json(result.page);
  });

  // A check, not a save. POST keeps the names out of URLs and server logs.
  router.post("/duplicate-check", async (req, res) => {
    const result = await patientService.findPossibleDuplicates(requireJsonObject(req.body));
    if (result.outcome !== "checked") throw toHttpError(result);
    res.json({ matches: result.matches });
  });

  router.get("/:id", async (req, res) => {
    const result = await patientService.get(req.params.id);
    if (result.outcome !== "found") throw toHttpError(result);
    res.json(result.patient);
  });

  router.post("/", async (req, res) => {
    const result = await patientService.create(requireJsonObject(req.body));
    if (result.outcome !== "created") throw toHttpError(result);
    res.status(201).location(`/api/patients/${result.patient.id}`).json(result.patient);
  });

  // PUT replaces the record: an optional field the body leaves out is cleared.
  router.put("/:id", async (req, res) => {
    const result = await patientService.update(req.params.id, requireJsonObject(req.body));
    if (result.outcome !== "updated") throw toHttpError(result);
    res.json(result.patient);
  });

  // PATCH changes the status and nothing else: { "status": "Active" }.
  router.patch("/:id", async (req, res) => {
    const result = await patientService.changeStatus(req.params.id, requireJsonObject(req.body));
    if (result.outcome !== "updated") throw toHttpError(result);
    res.json(result.patient);
  });

  router.delete("/:id", async (req, res) => {
    const result = await patientService.remove(req.params.id);
    if (result.outcome !== "deleted") throw toHttpError(result);
    res.status(204).end();
  });

  return router;
}
