import { randomUUID } from "node:crypto";
import pino from "pino";
import request from "supertest";
import { afterAll, beforeAll, expect, it } from "vitest";
import { createApp } from "../../src/app.ts";
import { readConfig } from "../../src/config.ts";
import { createPool } from "../../src/database.ts";
import { migrate } from "../../src/migrate.ts";
import { taskRepository } from "../../src/tasks.ts";

const config = readConfig();
const pool = createPool(config);
const ids: string[] = [];
const http = request(
  createApp({
    config,
    logger: pino({ level: "silent" }),
    tasks: taskRepository(pool),
    ready: async () => {
      await pool.query("SELECT id FROM tasks LIMIT 0");
    },
  }),
);

beforeAll(() => migrate(pool));
afterAll(async () => {
  try {
    if (ids.length)
      await pool.query("DELETE FROM tasks WHERE id = ANY($1::uuid[])", [ids]);
  } finally {
    await pool.end();
  }
});

it("migrates idempotently and reports ready against PostgreSQL", async () => {
  await migrate(pool);
  await http.get("/health/ready").expect(200);
});

it("creates, reads through a new connection, lists, patches and deletes tasks", async () => {
  const title = "integration " + randomUUID();
  const created = await http
    .post("/api/tasks")
    .send({ title, description: "fixture" })
    .expect(201);
  const id: string = created.body.id;
  ids.push(id);
  expect(created.headers.location).toBe("/api/tasks/" + id);
  const secondPool = createPool(config);
  try {
    expect(await taskRepository(secondPool).get(id)).toMatchObject({
      title,
      status: "pending",
    });
  } finally {
    await secondPool.end();
  }
  const list = await http.get("/api/tasks?limit=100").expect(200);
  expect(list.body).toContainEqual(created.body);
  await http
    .patch("/api/tasks/" + id)
    .send({})
    .expect(400);
  const patched = await http
    .patch("/api/tasks/" + id)
    .send({ status: "completed", description: null })
    .expect(200);
  expect(patched.body).toMatchObject({
    title,
    status: "completed",
    description: null,
  });
  await http.delete("/api/tasks/" + id).expect(204);
  await http.get("/api/tasks/" + id).expect(404);
});
