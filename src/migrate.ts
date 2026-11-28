import { readFile } from "node:fs/promises";
import { createPool } from "./database.ts";
import { readConfig } from "./config.ts";

export async function migrate(pool: ReturnType<typeof createPool>) {
  const sql = await readFile(
    new URL("../database/migrations/001_create_tasks.sql", import.meta.url),
    "utf8",
  );
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(806134)");
    await client.query(sql);
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

if (import.meta.main) {
  try {
    const pool = createPool(readConfig());
    try {
      await migrate(pool);
      console.log(JSON.stringify({ event: "database_migrated", version: 1 }));
    } finally {
      await pool.end();
    }
  } catch {
    console.error(
      JSON.stringify({ event: "migration_failed", code: "MIGRATION_FAILED" }),
    );
    process.exitCode = 1;
  }
}
