'use strict';

const { loadConfig } = require('./config');
const { createDatabase } = require('./database');
const { createApp } = require('./app');

async function start() {
  const config = loadConfig();

  const database = createDatabase(config);

  try {
    await database.connect();

    const app = createApp({
      database,
      config
    });

    const server = app.listen(
      config.port,
      config.host,
      () => {
        console.log(
          `Application listening on port ${config.port}`
        );

        console.log(
          `Environment: ${config.environment}`
        );

        console.log(
          `Version: ${config.version}`
        );
      }
    );

    let shuttingDown = false;

    async function shutdown(signal) {
      if (shuttingDown) {
        return;
      }

      shuttingDown = true;

      console.log(
        `${signal} received. Starting graceful shutdown`
      );

      const timeout = setTimeout(() => {
        console.error('Forced shutdown after timeout');
        process.exit(1);
      }, 10000);

      timeout.unref();

      server.close(async (error) => {
        try {
          await database.close();

          if (error) {
            throw error;
          }

          console.log('Graceful shutdown completed');

          process.exitCode = 0;
        } catch {
          console.error('Graceful shutdown failed');

          process.exitCode = 1;
        } finally {
          clearTimeout(timeout);
        }
      });
    }

    process.on('SIGTERM', () => shutdown('SIGTERM'));
    process.on('SIGINT', () => shutdown('SIGINT'));

    server.on('error', async (error) => {
      console.error('HTTP server error:', error.code);

      try {
        await database.close();
      } finally {
        process.exit(1);
      }
    });

  } catch (error) {
    await database.close().catch(() => {});

    throw error;
  }
}

start().catch((error) => {
  console.error('Application startup failed:', error.name);

  process.exit(1);
});