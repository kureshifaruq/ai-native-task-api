-- Create the initial tasks table.
-- The ownership migration adds user_id separately.

CREATE TABLE IF NOT EXISTS tasks (
    id UUID NOT NULL,
    title VARCHAR(200) NOT NULL,
    description VARCHAR(1000),
    status VARCHAR(20) NOT NULL DEFAULT 'pending',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT tasks_pkey PRIMARY KEY (id),
    CONSTRAINT tasks_status_check
        CHECK (status IN ('pending', 'in_progress', 'completed'))
);