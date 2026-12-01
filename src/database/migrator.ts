import { readFile } from 'node:fs/promises';
import path from 'node:path';

import type { LogFn, MigrationParams, RunnableMigration } from 'umzug';
import { Umzug } from 'umzug';

import { pool } from '../config/database.js';
import {
  applySqlFile,
  PostgresMigrationStorage,
  type MigrationContext,
} from './migration-storage.js';

const MIGRATIONS_DIR = path.join(process.cwd(), 'migrations');
const UP_SUFFIX = '.up.sql';

function logMessage(level: 'info' | 'warn' | 'error' | 'debug'): LogFn {
  return (message) => {
    const event = typeof message.event === 'string' ? message.event : level;
    const name = typeof message.name === 'string' ? message.name : '';
    const text = name.length > 0 ? `${event} ${name}` : event;
    console[level](text);
  };
}

function toDownPath(upPath: string): string {
  if (!upPath.endsWith(UP_SUFFIX)) {
    throw new Error(`Expected an .up.sql migration path, received ${upPath}`);
  }

  return `${upPath.slice(0, -UP_SUFFIX.length)}.down.sql`;
}

async function readSqlFile(filePath: string): Promise<string> {
  try {
    return await readFile(filePath, 'utf8');
  } catch (error) {
    const code =
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      typeof error.code === 'string'
        ? error.code
        : undefined;

    if (code === 'ENOENT') {
      throw new Error(`Migration file not found: ${filePath}`);
    }

    throw error;
  }
}

// Load paired .up.sql / .down.sql files. History is committed by the storage.
function resolveSqlMigration(
  params: MigrationParams<MigrationContext>,
): RunnableMigration<MigrationContext> {
  const filepath = params.path;

  if (!filepath) {
    throw new Error(`Migration ${params.name} does not have a file path`);
  }

  return {
    name: params.name,
    path: filepath,
    up: async ({ context }) => {
      const sql = await readSqlFile(filepath);
      await applySqlFile(context, filepath, sql);
    },
    down: async ({ context }) => {
      const downPath = toDownPath(filepath);
      const sql = await readSqlFile(downPath);
      await applySqlFile(context, downPath, sql);
    },
  };
}

// Migration runner. Callers must invoke up, down, or status explicitly.
export const migrator = new Umzug<MigrationContext>({
  migrations: {
    glob: ['migrations/*.up.sql', { cwd: process.cwd() }],
    resolve: resolveSqlMigration,
  },
  context: () => ({
    pool,
    client: null,
  }),
  storage: new PostgresMigrationStorage(),
  logger: {
    info: logMessage('info'),
    warn: logMessage('warn'),
    error: logMessage('error'),
    debug: logMessage('debug'),
  },
  create: {
    folder: MIGRATIONS_DIR,
  },
});
