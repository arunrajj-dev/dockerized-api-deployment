import { z } from "zod";

const schema = z.object({
  NODE_ENV: z
    .enum(["development", "test", "production"])
    .default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  PGHOST: z.string().min(1).default("127.0.0.1"),
  PGPORT: z.coerce.number().int().min(1).max(65535).default(5432),
  PGDATABASE: z.string().min(1).default("tasks"),
  PGUSER: z.string().min(1).default("tasks"),
  PGPASSWORD: z.string().min(1),
  LOG_LEVEL: z
    .enum(["silent", "debug", "info", "warn", "error"])
    .default("info"),
  OPS_TOKEN: z.preprocess(
    (value) => (value === "" ? undefined : value),
    z.string().min(24).optional(),
  ),
  APP_VERSION: z.string().min(1).default("1.0.0"),
  APP_REVISION: z.string().min(1).default("local"),
  SHUTDOWN_MS: z.coerce.number().int().min(100).max(20000).default(10000),
});

export function readConfig(input: NodeJS.ProcessEnv = process.env) {
  const parsed = schema.safeParse(input);
  if (!parsed.success)
    throw new Error(
      "Invalid environment variables: " +
        parsed.error.issues.map((issue) => issue.path.join(".")).join(", "),
    );
  return parsed.data;
}

export type Config = ReturnType<typeof readConfig>;
