import pg from "pg";
import type { Config } from "./config.ts";

export function createPool(config: Config) {
  return new pg.Pool({
    host: config.PGHOST,
    port: config.PGPORT,
    user: config.PGUSER,
    database: config.PGDATABASE,
    password: config.PGPASSWORD,
    max: 10,
    connectionTimeoutMillis: 1000,
    statement_timeout: 1500,
    query_timeout: 2000,
  });
}
