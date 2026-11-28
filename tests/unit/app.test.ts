import pino from "pino";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { createApp } from "../../src/app.ts";
import { readConfig } from "../../src/config.ts";

function setup(env: NodeJS.ProcessEnv = {}, ready = async () => {}) {
  const lines: string[] = [];
  const logger = pino(
    { base: { version: "test" } },
    { write: (line) => lines.push(line) },
  );
  const tasks = {
    get: vi.fn().mockResolvedValue(undefined),
    list: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  };
  const config = readConfig({
    NODE_ENV: "test",
    PGPASSWORD: "fixture",
    ...env,
  });
  return {
    http: request(createApp({ config, logger, tasks, ready })),
    tasks,
    lines,
  };
}

describe("HTTP and configuration", () => {
  it("rejects missing credentials without leaking submitted values", () => {
    expect(() => readConfig({ PORT: "invalid" })).toThrow(/PORT.*PGPASSWORD/);
  });

  it("stays live when readiness fails", async () => {
    const { http } = setup({}, async () => {
      throw new Error("database offline");
    });
    await http.get("/health/live").expect(200, { status: "live" });
    const failed = await http.get("/health/ready").expect(503);
    expect(failed.body.error.code).toBe("DATABASE_UNAVAILABLE");
    const metrics = await http.get("/metrics").expect(200);
    expect(metrics.text).toContain("api_database_errors_total 1");
  });

  it("accepts a successful readiness check", async () => {
    await setup().http.get("/health/ready").expect(200, { status: "ready" });
  });

  it("rejects invalid task bodies before writing", async () => {
    const { http, tasks } = setup();
    const response = await http
      .post("/api/tasks")
      .send({ title: " ", extra: true })
      .expect(400);
    expect(response.body.error.requestId).toBe(
      response.headers["x-request-id"],
    );
    expect(tasks.create).not.toHaveBeenCalled();
  });

  it("reports malformed and oversized JSON", async () => {
    const { http } = setup();
    await http.post("/api/tasks").type("json").send("{").expect(400);
    await http
      .post("/api/tasks")
      .send({ title: "x".repeat(17000) })
      .expect(413);
  });

  it("reports not found and validates IDs and pagination", async () => {
    const { http } = setup();
    await http.get("/api/tasks/invalid").expect(400);
    await http.get("/api/tasks?limit=101").expect(400);
    await http
      .get("/api/tasks/91804dfb-6139-42cb-adfe-80ec1d0d591f")
      .expect(404);
    await http.get("/unknown").expect(404);
  });

  it("emits structured logs without IDs in routes or credentials in messages", async () => {
    const { http, lines } = setup();
    const response = await http
      .get("/api/tasks/91804dfb-6139-42cb-adfe-80ec1d0d591f")
      .set("Authorization", "Bearer fixture-secret")
      .expect(404);
    expect(lines.join("")).not.toMatch(/fixture-secret|91804dfb/);
    expect(JSON.parse(lines.at(-1)!)).toMatchObject({
      route: "/api/tasks/:id",
      status: 404,
      version: "test",
      requestId: response.headers["x-request-id"],
      durationMs: expect.any(Number),
    });
  });

  it("restricts production operational endpoints", async () => {
    const token = "unit-fixture-token-0123456789";
    const protectedApp = setup({
      NODE_ENV: "production",
      OPS_TOKEN: token,
    }).http;
    await setup({ NODE_ENV: "production" }).http.get("/metrics").expect(404);
    await protectedApp.get("/metrics").expect(401);
    await protectedApp
      .get("/metrics")
      .set("Authorization", "Bearer " + token)
      .expect(200);
    await protectedApp
      .get("/api/info")
      .set("Authorization", "Bearer " + token)
      .expect(200, { version: "1.0.0", revision: "local" });
  });
});
