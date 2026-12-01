
import type { Pool, PoolClient } from 'pg';
import type { MigrationParams, UmzugStorage } from 'umzug';

// Shared by the SQL runner and storage so a migration and its history row commit together.
export type MigrationContext = {
  pool: Pool;
  client: PoolClient | null;
};

const CREATE_MIGRATION_META = `
  CREATE TABLE IF NOT EXISTS migration_meta (
    name TEXT PRIMARY KEY,
    executed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )
`;

// Stable advisory lock ID for migration metadata initialization.
const MIGRATION_LOCK_ID = '7142026112801';

// Initialize migration history safely, even if multiple processes start together.
async function ensureMigrationTable(pool: Pool): Promise<void> {
  const client = await pool.connect();
  let transactionStarted = false;

  try {
    await client.query('BEGIN');
    transactionStarted = true;

    await client.query(
      'SELECT pg_advisory_xact_lock($1::bigint)',
      [MIGRATION_LOCK_ID],
    );

    await client.query(CREATE_MIGRATION_META);

    await client.query('COMMIT');
    transactionStarted = false;
  } catch (error) {
    if (transactionStarted) {
      try {
        await client.query('ROLLBACK');
      } catch (rollbackError) {
        console.error(
          'Failed to roll back migration table initialization:',
          rollbackError,
        );
      }
    }

    throw error;
  } finally {
    client.release();
  }
}

async function beginMigration(context: MigrationContext): Promise<PoolClient> {
  if (context.client) {
    throw new Error('A migration transaction is already open');
  }

  const client = await context.pool.connect();
  context.client = client;

  try {
    await client.query('BEGIN');
    return client;
  } catch (error) {
    context.client = null;
    client.release();
    throw error;
  }
}

async function commitMigration(context: MigrationContext): Promise<void> {
  const client = context.client;

  if (!client) {
    throw new Error('No migration transaction is open');
  }

  try {
    await client.query('COMMIT');
  } catch (error) {
    try {
      await client.query('ROLLBACK');
    } catch (rollbackError) {
      console.error('Failed to roll back migration transaction:', rollbackError);
    }

    throw error;
  } finally {
    context.client = null;
    client.release();
  }
}

async function rollbackMigration(context: MigrationContext): Promise<void> {
  const client = context.client;

  if (!client) {
    return;
  }

  context.client = null;

  try {
    await client.query('ROLLBACK');
  } finally {
    client.release();
  }
}

// Execute SQL inside a transaction that stays open for history recording.
export async function applySqlFile(
  context: MigrationContext,
  filePath: string,
  sql: string,
): Promise<void> {
  const client = await beginMigration(context);

  try {
    if (sql.trim().length > 0) {
      await client.query(sql);
    }
  } catch (error) {
    await rollbackMigration(context);

    const detail = error instanceof Error ? error.message : String(error);

    throw new Error(
      `Failed to execute migration file ${filePath}: ${detail}`,
      { cause: error },
    );
  }
}

// Records applied and reverted migrations in migration_meta.
export class PostgresMigrationStorage
  implements UmzugStorage<MigrationContext>
{
  async logMigration({
    name,
    context,
  }: MigrationParams<MigrationContext>): Promise<void> {
    const client = context.client;

    if (!client) {
      throw new Error(
        `Cannot record migration ${name} because no transaction is open`,
      );
    }

    try {
      await client.query(
        'INSERT INTO migration_meta (name) VALUES ($1)',
        [name],
      );

      await commitMigration(context);
    } catch (error) {
      await rollbackMigration(context);
      throw error;
    }
  }

  async unlogMigration({
    name,
    context,
  }: MigrationParams<MigrationContext>): Promise<void> {
    const client = context.client;

    if (!client) {
      throw new Error(
        `Cannot remove migration ${name} because no transaction is open`,
      );
    }

    try {
      const result = await client.query(
        'DELETE FROM migration_meta WHERE name = $1',
        [name],
      );

      if (result.rowCount !== 1) {
        throw new Error(
          `Migration ${name} was not recorded in migration_meta`,
        );
      }

      await commitMigration(context);
    } catch (error) {
      await rollbackMigration(context);
      throw error;
    }
  }

  async executed({
    context,
  }: Pick<MigrationParams<MigrationContext>, 'context'>): Promise<string[]> {
    await ensureMigrationTable(context.pool);

    const result = await context.pool.query<{ name: string }>(
      `SELECT name
       FROM migration_meta
       ORDER BY executed_at ASC, name ASC`,
    );

    return result.rows.map((row) => row.name);
  }
}
