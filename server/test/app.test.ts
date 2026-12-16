import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import request from "supertest";
import { afterAll, afterEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app.js";
import { createPool } from "../src/db/pool.js";
import { PatientRepository } from "../src/patients/patientRepository.js";
import { TEST_DATABASE_URL } from "./testDatabase.js";

const db = createPool(TEST_DATABASE_URL);
const api = request(createApp({ db }));

const SOME_ID = "0b9f6c1e-3d2a-4a57-9c1b-7e5f2d8a4c10";

afterEach(() => {
  vi.restoreAllMocks();
});

afterAll(async () => {
  await db.end();
});

describe("health check", () => {
  it("returns 503 when the database cannot be reached", async () => {
    // Port 1 has nothing listening, so every query fails at once.
    const unreachable = createPool("postgres://patients:patients@127.0.0.1:1/patients");
    try {
      const response = await request(createApp({ db: unreachable }))
        .get("/api/health")
        .expect(503);

      expect(response.body).toEqual({ status: "unavailable" });
    } finally {
      await unreachable.end();
    }
  });
});

describe("errors the routes do not raise themselves", () => {
  it("refuses a body over 10 kB with 413 in the shared error format", async () => {
    const response = await api
      .post("/api/patients")
      .send({ firstName: "x".repeat(11 * 1024), lastName: "Okafor" })
      .expect(413);

    expect(response.body.error.code).toBe("PAYLOAD_TOO_LARGE");
  });

  it("answers an unexpected failure with 500 and keeps its details on the server", async () => {
    const failure = new Error('password authentication failed for user "patients"');
    vi.spyOn(PatientRepository.prototype, "findById").mockRejectedValueOnce(failure);
    const log = vi.spyOn(console, "error").mockImplementation(() => {});

    const response = await api.get(`/api/patients/${SOME_ID}`).expect(500);

    expect(response.body.error.code).toBe("INTERNAL_ERROR");
    expect(JSON.stringify(response.body)).not.toContain("password");
    expect(log).toHaveBeenCalledWith(failure);
  });
});

describe("serving the built client", () => {
  const clientDist = fs.mkdtempSync(path.join(os.tmpdir(), "client-dist-"));
  fs.mkdirSync(path.join(clientDist, "assets"));
  fs.writeFileSync(
    path.join(clientDist, "index.html"),
    "<!doctype html><title>Patient Records</title>",
  );
  fs.writeFileSync(path.join(clientDist, "assets", "app.js"), "console.log('app');");
  const site = request(createApp({ db, clientDist }));

  afterAll(() => {
    fs.rmSync(clientDist, { recursive: true, force: true });
  });

  it("serves built files as they are", async () => {
    const response = await site.get("/assets/app.js").expect(200);

    expect(response.headers["content-type"]).toMatch(/javascript/);
  });

  it("answers an app address such as /patients/:id with index.html", async () => {
    const response = await site.get(`/patients/${SOME_ID}`).expect(200);

    expect(response.headers["content-type"]).toMatch(/html/);
    expect(response.text).toContain("<title>Patient Records</title>");
  });

  it("still answers an unknown API route with a JSON 404, not the page", async () => {
    const response = await site.get("/api/appointments").expect(404);

    expect(response.body.error.code).toBe("NOT_FOUND");
  });

  it("does not serve the page when the build folder is missing", async () => {
    const withoutBuild = request(createApp({ db, clientDist: path.join(clientDist, "missing") }));

    await withoutBuild.get("/patients").expect(404);
  });
});
