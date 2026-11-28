import { once } from "node:events";
import pino from "pino";
import { createApp } from "./app.ts";
import { readConfig } from "./config.ts";
import { createPool } from "./database.ts";
import { migrate } from "./migrate.ts";

async function start() {
  const config = readConfig();
  const logger = pino({
    level: config.LOG_LEVEL,
    base: { version: config.APP_VERSION },
  });
  const pool = createPool(config);
  pool.on("error", () =>
    logger.error(
      { code: "DATABASE_IDLE_ERROR" },
      "idle database connection failed",
    ),
  );
  let draining = false;
  const app = createApp({
    config,
    logger,
    tasks: taskRepository(pool),
    draining: () => draining,
    ready: async () => {
      await pool.query("SELECT id FROM tasks LIMIT 0");
    },
  });
  try {
    await migrate(pool);
  } catch {
    await pool.end();
    throw new Error("DATABASE_STARTUP_FAILED");
  }
  const server = app.listen(config.PORT, "0.0.0.0");
  server.requestTimeout = 15000;
  server.headersTimeout = 10000;

  const stop = async (signal: NodeJS.Signals) => {
    if (draining) return;
    draining = true;
    logger.info({ signal }, "shutdown started");
    const deadline = setTimeout(() => {
      logger.error({ code: "SHUTDOWN_TIMEOUT" }, "shutdown deadline exceeded");
      process.exit(1);
    }, config.SHUTDOWN_MS);
    try {
      await new Promise<void>((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve())),
      );
      await pool.end();
      logger.info("shutdown completed");
    } catch {
      process.exitCode = 1;
      logger.error({ code: "SHUTDOWN_FAILED" }, "shutdown failed");
      await pool.end();
    } finally {
      clearTimeout(deadline);
    }
  };
  try {
    await once(server, "listening");
  } catch {
    await pool.end();
    throw new Error("HTTP_STARTUP_FAILED");
  }
  process.on("SIGTERM", stop);
  process.on("SIGINT", stop);
  logger.info({ port: config.PORT }, "server listening");
}

import { taskRepository } from "./tasks.ts";

start().catch((error: Error) => {
  console.error(
    JSON.stringify({ event: "startup_failed", code: error.message }),
  );
  process.exitCode = 1;
});
