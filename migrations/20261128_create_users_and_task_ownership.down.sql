
-- Remove the task ownership index.
DROP INDEX IF EXISTS tasks_user_id_created_at_idx;

-- Remove the ownership relationship.
ALTER TABLE tasks
    DROP CONSTRAINT IF EXISTS tasks_user_id_fkey;

-- Remove the user ownership column.
ALTER TABLE tasks
    DROP COLUMN IF EXISTS user_id;

-- Remove the email index.
DROP INDEX IF EXISTS users_email_lower_unique_idx;

-- Remove users table.
DROP TABLE IF EXISTS users;
