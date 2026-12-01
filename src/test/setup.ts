
import { config } from 'dotenv';

// Load test environment before importing the database pool.
config({
  path: '.env.test',
  override: true,
});

// Safety guard: never run automated tests against development DB.
if (process.env.DB_NAME !== 'ai_task_api_test') {
  throw new Error(
    `Unsafe test database: expected ai_task_api_test, received ${process.env.DB_NAME}`,
  );
}

// Import the pool only after loading test environment variables.
const { pool } = await import('../config/database.js');

// Verify that database migrations have been applied.
const result = await pool.query(`
  SELECT
    to_regclass('public.users') AS users_table,
    to_regclass('public.tasks') AS tasks_table,
    to_regclass('public.migration_meta') AS migration_table
`);

const schema = result.rows[0];

if (!schema.users_table || !schema.tasks_table || !schema.migration_table) {
  throw new Error(
    'Test database schema is incomplete. Run the database migrations first.',
  );
}

// Verify task ownership column exists.
const ownershipColumn = await pool.query(`
  SELECT 1
  FROM information_schema.columns
  WHERE table_schema = 'public'
    AND table_name = 'tasks'
    AND column_name = 'user_id'
    AND is_nullable = 'NO'
`);

if (ownershipColumn.rowCount !== 1) {
  throw new Error(
    'Test database is missing the required tasks.user_id NOT NULL column.',
  );
}
