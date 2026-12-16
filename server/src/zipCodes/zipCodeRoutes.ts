import { Router } from "express";
import { zipCodeNotFound } from "../http/errors.js";
import { lookUpZipCode } from "./zipCodeLookup.js";

export function createZipCodeRouter(): Router {
  const router = Router();

  router.get("/:zip", (req, res) => {
    const match = lookUpZipCode(req.params.zip);
    if (!match) throw zipCodeNotFound();

    // ZIP codes rarely change, so the browser may keep the answer for a day.
    res.set("Cache-Control", "private, max-age=86400").json(match);
  });

  return router;
}
