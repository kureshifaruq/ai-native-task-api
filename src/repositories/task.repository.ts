
import { randomUUID } from 'node:crypto';
import { pool } from '../config/database.js';

export type TaskStatus = 'pending' | 'in_progress' | 'completed';

export type Task = {
  id: string;
  title: string;
  description?: string;
  status: TaskStatus;
  createdAt: string;
};

type TaskRow = {
  id: string;
  title: string;
  description: string | null;
  status: TaskStatus;
  created_at: Date;
};

// Convert PostgreSQL column names into API response fields.
function mapTask(row: TaskRow): Task {
  return {
    id: row.id,
    title: row.title,
    ...(row.description !== null && {
      description: row.description,
    }),
    status: row.status,
    createdAt: row.created_at.toISOString(),
  };
}

// Create a task for a specific user.
export async function createTask(
  userId: string,
  input: { title: string; description?: string },
): Promise<Task> {
  const id = randomUUID();

  const result = await pool.query<TaskRow>(
    `INSERT INTO tasks (id, user_id, title, description)
     VALUES ($1, $2, $3, $4)
     RETURNING id, title, description, status, created_at`,
    [id, userId, input.title, input.description ?? null],
  );

  return mapTask(result.rows[0]!);
}

// Retrieve all tasks belonging to a specific user.
export async function getTasks(userId: string): Promise<Task[]> {
  const result = await pool.query<TaskRow>(
    `SELECT id, title, description, status, created_at
     FROM tasks
     WHERE user_id = $1
     ORDER BY created_at DESC, id DESC`,
    [userId],
  );

  return result.rows.map(mapTask);
}

// Retrieve one task belonging to a specific user.
export async function getTaskById(
  userId: string,
  id: string,
): Promise<Task | null> {
  const result = await pool.query<TaskRow>(
    `SELECT id, title, description, status, created_at
     FROM tasks
     WHERE user_id = $1 AND id = $2`,
    [userId, id],
  );

  return result.rows[0] ? mapTask(result.rows[0]) : null;
}

// Update a task belonging to a specific user.
export async function updateTask(
  userId: string,
  id: string,
  input: {
    title?: string;
    description?: string;
    status?: TaskStatus;
  },
): Promise<Task | null> {
  const fields: string[] = [];
  const values: unknown[] = [];

  if (input.title !== undefined) {
    values.push(input.title);
    fields.push(`title = $${values.length}`);
  }

  if (input.description !== undefined) {
    values.push(input.description);
    fields.push(`description = $${values.length}`);
  }

  if (input.status !== undefined) {
    values.push(input.status);
    fields.push(`status = $${values.length}`);
  }

  if (fields.length === 0) {
    return getTaskById(userId, id);
  }

  values.push(userId);
  const userIdPosition = values.length;

  values.push(id);
  const taskIdPosition = values.length;

  const result = await pool.query<TaskRow>(
    `UPDATE tasks
     SET ${fields.join(', ')}
     WHERE user_id = $${userIdPosition}
       AND id = $${taskIdPosition}
     RETURNING id, title, description, status, created_at`,
    values,
  );

  return result.rows[0] ? mapTask(result.rows[0]) : null;
}

// Delete a task belonging to a specific user.
export async function deleteTask(
  userId: string,
  id: string,
): Promise<boolean> {
  const result = await pool.query(
    `DELETE FROM tasks
     WHERE user_id = $1 AND id = $2`,
    [userId, id],
  );

  return result.rowCount === 1;
}
