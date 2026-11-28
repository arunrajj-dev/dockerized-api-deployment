import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import { z } from "zod";

const status = z.enum(["pending", "in_progress", "completed"]);
export const createTask = z.strictObject({
  title: z.string().trim().min(1).max(200),
  description: z.string().max(2000).nullable().optional(),
  status: status.optional(),
});
export const updateTask = createTask
  .partial()
  .refine((body) => Object.keys(body).length > 0, "Provide at least one field");
export const taskId = z.uuid();
export const page = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).max(100000).default(0),
});

export type Task = {
  id: string;
  title: string;
  description: string | null;
  status: z.infer<typeof status>;
  createdAt: string;
  updatedAt: string;
};
type TaskRow = Omit<Task, "createdAt" | "updatedAt"> & {
  createdAt: Date;
  updatedAt: Date;
};
const columns =
  'id, title, description, status, created_at AS "createdAt", updated_at AS "updatedAt"';

function serialize(row: TaskRow) {
  return {
    ...row,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function taskRepository(pool: Pool) {
  return {
    async list({ limit, offset }: z.infer<typeof page>) {
      const result = await pool.query<TaskRow>(
        "SELECT " +
          columns +
          " FROM tasks ORDER BY created_at DESC, id DESC LIMIT $1 OFFSET $2",
        [limit, offset],
      );
      return result.rows.map(serialize);
    },
    async get(id: string) {
      const result = await pool.query<TaskRow>(
        "SELECT " + columns + " FROM tasks WHERE id = $1",
        [id],
      );
      return result.rows[0] && serialize(result.rows[0]);
    },
    async create(task: z.infer<typeof createTask>) {
      const result = await pool.query<TaskRow>(
        "INSERT INTO tasks (id, title, description, status) VALUES ($1, $2, $3, $4) RETURNING " +
          columns,
        [
          randomUUID(),
          task.title,
          task.description ?? null,
          task.status ?? "pending",
        ],
      );
      return serialize(result.rows[0]!);
    },
    async update(id: string, patch: z.infer<typeof updateTask>) {
      const result = await pool.query<TaskRow>(
        "UPDATE tasks SET title = COALESCE($2, title), status = COALESCE($3, status), description = CASE WHEN $4::boolean THEN $5 ELSE description END, updated_at = clock_timestamp() WHERE id = $1 RETURNING " +
          columns,
        [
          id,
          patch.title,
          patch.status,
          Object.hasOwn(patch, "description"),
          patch.description,
        ],
      );
      return result.rows[0] && serialize(result.rows[0]);
    },
    async delete(id: string) {
      return (
        (await pool.query("DELETE FROM tasks WHERE id = $1", [id])).rowCount ===
        1
      );
    },
  };
}
