
-- 1. Create users table.
CREATE TABLE users (
    id UUID PRIMARY KEY,
    email VARCHAR(255) NOT NULL,
    password_hash TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Enforce case-insensitive email uniqueness.
CREATE UNIQUE INDEX users_email_lower_unique_idx
    ON users (LOWER(email));

-- 3. Existing tasks are only test data.
-- Remove them before introducing mandatory ownership.
DELETE FROM tasks;

-- 4. Add mandatory user ownership.
ALTER TABLE tasks
    ADD COLUMN user_id UUID NOT NULL;

-- 5. Connect tasks to their owners.
ALTER TABLE tasks
    ADD CONSTRAINT tasks_user_id_fkey
    FOREIGN KEY (user_id)
    REFERENCES users(id)
    ON DELETE CASCADE;

-- 6. Optimize queries for user-specific task listing.
CREATE INDEX tasks_user_id_created_at_idx
    ON tasks (user_id, created_at DESC);
