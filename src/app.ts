import { createHash, randomUUID, timingSafeEqual } from "node:crypto";
import express, {
  type ErrorRequestHandler,
  type Request,
  type RequestHandler,
} from "express";
import type { Logger } from "pino";
import {
  Counter,
  Gauge,
  Histogram,
  Registry,
  collectDefaultMetrics,
} from "prom-client";
import { ZodError } from "zod";
import type { Config } from "./config.ts";
import {
  createTask,
  updateTask,
  page,
  taskId,
  type taskRepository,
} from "./tasks.ts";

export function createApp({
  config,
  logger,
  tasks,
  ready,
  draining = () => false,
}: {
  config: Config;
  logger: Logger;
  tasks: ReturnType<typeof taskRepository>;
  ready: () => Promise<void>;
  draining?: () => boolean;
}) {
  const app = express();
  app.disable("x-powered-by");
  const registry = new Registry();
  collectDefaultMetrics({ register: registry });
  const duration = new Histogram({
    name: "api_request_duration_seconds",
    help: "Completed request duration",
    labelNames: ["route", "status_class"],
    registers: [registry],
  });
  const total = new Counter({
    name: "api_requests_total",
    help: "Completed requests",
    labelNames: ["route", "status_class"],
    registers: [registry],
  });
  const active = new Gauge({
    name: "api_active_requests",
    help: "Active requests",
    registers: [registry],
  });
  const dbErrors = new Counter({
    name: "api_database_errors_total",
    help: "Database check and query failures",
    registers: [registry],
  });
  new Gauge({
    name: "api_uptime_seconds",
    help: "Process uptime",
    registers: [registry],
    collect() {
      this.set(process.uptime());
    },
  });
  const hash = (value: string) => createHash("sha256").update(value).digest();

  function fail(
    request: Request,
    response: express.Response,
    status: number,
    code: string,
  ) {
    if (status >= 500)
      logger.warn(
        {
          requestId: response.getHeader("x-request-id"),
          method: request.method,
          code,
        },
        code,
      );
    response
      .status(status)
      .json({ error: { code, requestId: response.getHeader("x-request-id") } });
  }

  app.use((req, res, next) => {
    const requestId = randomUUID();
    res.set("x-request-id", requestId);
    active.inc();
    const start = process.hrtime.bigint();
    res.once("close", () => {
      active.dec();
      const seconds = Number(process.hrtime.bigint() - start) / 1e9;
      const route =
        typeof req.route?.path === "string" ? req.route.path : "unmatched";
      const status = res.writableFinished ? res.statusCode : 499;
      const labels = { route, status_class: Math.floor(status / 100) + "xx" };
      total.inc(labels);
      duration.observe(labels, seconds);
      logger.info(
        {
          requestId,
          method: req.method,
          route,
          status,
          durationMs: seconds * 1000,
        },
        "request completed",
      );
    });
    next();
  });

  const ops: RequestHandler = (req, res, next) => {
    const token = config.OPS_TOKEN;
    if (config.NODE_ENV !== "production" && !token) return next();
    if (!token) return fail(req, res, 404, "NOT_FOUND");
    if (
      !timingSafeEqual(
        hash("Bearer " + token),
        hash(req.get("authorization") ?? ""),
      )
    )
      return fail(req, res, 401, "UNAUTHORIZED");
    next();
  };

  app.get("/health/live", (_req, res) => res.json({ status: "live" }));
  app.get("/health/ready", async (req, res) => {
    if (draining()) return fail(req, res, 503, "DRAINING");
    try {
      await ready();
      res.json({ status: "ready" });
    } catch {
      dbErrors.inc();
      fail(req, res, 503, "DATABASE_UNAVAILABLE");
    }
  });
  app.get("/api/info", ops, (_req, res) =>
    res.json({ version: config.APP_VERSION, revision: config.APP_REVISION }),
  );
  app.get("/metrics", ops, async (_req, res) =>
    res.type(registry.contentType).send(await registry.metrics()),
  );
  app.use("/api/tasks", express.json({ limit: "16kb" }));
  app.get("/api/tasks", async (req, res) =>
    res.json(await tasks.list(page.parse(req.query))),
  );
  app.get("/api/tasks/:id", async (req, res) => {
    const task = await tasks.get(taskId.parse(req.params.id));
    if (!task) return fail(req, res, 404, "TASK_NOT_FOUND");
    res.json(task);
  });
  app.post("/api/tasks", async (req, res) => {
    const task = await tasks.create(createTask.parse(req.body));
    res
      .location("/api/tasks/" + task.id)
      .status(201)
      .json(task);
  });
  app.patch("/api/tasks/:id", async (req, res) => {
    const task = await tasks.update(
      taskId.parse(req.params.id),
      updateTask.parse(req.body),
    );
    if (!task) return fail(req, res, 404, "TASK_NOT_FOUND");
    res.json(task);
  });
  app.delete("/api/tasks/:id", async (req, res) => {
    if (!(await tasks.delete(taskId.parse(req.params.id))))
      return fail(req, res, 404, "TASK_NOT_FOUND");
    res.sendStatus(204);
  });
  app.use((req, res) => fail(req, res, 404, "NOT_FOUND"));

  const handleError: ErrorRequestHandler = (error, req, res, next) => {
    if (res.headersSent) return next(error);
    if (error instanceof ZodError) return fail(req, res, 400, "INVALID_INPUT");
    if (error.type === "entity.parse.failed")
      return fail(req, res, 400, "INVALID_JSON");
    if (error.type === "entity.too.large")
      return fail(req, res, 413, "PAYLOAD_TOO_LARGE");
    if (error.status === 415)
      return fail(req, res, 415, "UNSUPPORTED_MEDIA_TYPE");
    dbErrors.inc();
    fail(req, res, 500, "REQUEST_FAILED");
  };
  app.use(handleError);
  return app;
}
