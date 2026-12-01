import 'dotenv/config';

import { pool } from '../config/database.js';
import { migrator } from './migrator.js';

type MigrationCommand = 'up' | 'down' | 'status';

function readCommand(argv: string[]): MigrationCommand {
  const command = argv[2];

  if (command === 'up' || command === 'down' || command === 'status') {
    return command;
  }

  throw new Error(
    `Unknown migration command "${command ?? ''}". Expected up, down, or status.`,
  );
}

function printNames(title: string, names: string[]): void {
  console.log(title);

  if (names.length === 0) {
    console.log('  (none)');
    return;
  }

  for (const name of names) {
    console.log(`  ${name}`);
  }
}

async function main(): Promise<void> {
  const command = readCommand(process.argv);

  if (command === 'up') {
    const applied = await migrator.up();

    if (applied.length === 0) {
      console.log('No pending migrations.');
      return;
    }

    printNames('Applied migrations:', applied.map((migration) => migration.name));
    return;
  }

  if (command === 'down') {
    const reverted = await migrator.down();

    if (reverted.length === 0) {
      console.log('No executed migrations to roll back.');
      return;
    }

    printNames(
      'Rolled back migrations:',
      reverted.map((migration) => migration.name),
    );
    return;
  }

  const executed = await migrator.executed();
  const pending = await migrator.pending();

  printNames(
    'Executed migrations:',
    executed.map((migration) => migration.name),
  );
  printNames(
    'Pending migrations:',
    pending.map((migration) => migration.name),
  );
}

try {
  await main();
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  await pool.end();
}
