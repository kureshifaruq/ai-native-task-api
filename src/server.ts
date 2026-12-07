
import 'dotenv/config';

import { buildApp } from './app.js';
import { env } from './config/env.js';
import { closeDatabaseConnection } from './config/database.js';

async function start() {
  let app: Awaited<ReturnType<typeof buildApp>> | undefined;

  try {
    const server = await buildApp();
    app = server;

    await server.listen({
      port: env.PORT,
      host: '0.0.0.0',
    });

    let shuttingDown = false;

    const shutdown = async (signal: string) => {
      if (shuttingDown) return;
      shuttingDown = true;

      server.log.info(`${signal} received. Shutting down gracefully...`);

      let exitCode = 0;

      try {
        await server.close();
      } catch (error) {
        server.log.error(error, 'Error closing Fastify application');
        exitCode = 1;
      }

      try {
        await closeDatabaseConnection();
      } catch (error) {
        server.log.error(error, 'Error closing database connection');
        exitCode = 1;
      }

      if (exitCode === 0) {
        server.log.info(
          'Server and database connections closed successfully.',
        );
      }

      process.exit(exitCode);
    };

    process.once('SIGINT', () => void shutdown('SIGINT'));
    process.once('SIGTERM', () => void shutdown('SIGTERM'));
  } catch (error) {
    if (app) {
      app.log.error(error);
    } else {
      console.error('Application startup failed:', error);
    }

    try {
      await app?.close();
    } catch (closeError) {
      console.error('Error closing Fastify application:', closeError);
    }

    try {
      await closeDatabaseConnection();
    } catch (dbError) {
      console.error('Error closing database connection:', dbError);
    }

    process.exit(1);
  }
}

start();
